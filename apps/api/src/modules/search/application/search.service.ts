import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import {
  SearchTaxonomyPort,
  type SearchTaxonomyOption,
  type SearchTaxonomySnapshot,
} from '../../../shared/kernel/catalog/search-taxonomy.port.js';
import { CollectionSearchPort } from '../../../shared/kernel/editorial/collection-search.port.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { PlatformSettingsService } from '../../platform/index.js';
import { BrandDirectoryService, ShopsService, type BrandSearchHit } from '../../shops/index.js';
import {
  collectMaterialWords,
  extractQuery,
  optionMatchConfidence,
  type ExtractedQuery,
  type SearchChip,
} from '../domain/attribute-extraction.js';
import { EmbeddingProvider } from '../domain/ports/embedding-provider.port.js';
import { applyFairExposure } from '../domain/fair-exposure.js';
import {
  applySynonyms,
  normalizeQuery,
  stemWord,
  tokenize,
  transliterateLatinWords,
} from '../domain/query-normalization.js';
import { mergeHybridResults } from '../domain/rrf.js';
import { detectIntent } from '../domain/search-intent.js';
import {
  diversifySimilar,
  SIMILAR_PROTECTED_POSITIONS,
} from '../domain/similar-diversification.js';
import type {
  SearchAttributeFilter,
  SearchFilters,
  SearchMaterialSectionItem,
  SearchMeta,
  SearchResult,
  SearchRow,
  SearchSections,
  SearchSuggestResult,
  SimilarResult,
} from '../domain/search-result.entity.js';
import { SearchRepository } from '../domain/search.repository.js';
import { toSearchItems } from './search-items.js';
import type { MetaQueryBody, SearchQueryBody, SuggestQueryBody } from './dto/search.query.js';

/** Поиск не должен ждать столько же, сколько воркер: иначе UI «висит» (MVP §7.5). */
const QUERY_EMBEDDING_TIMEOUT_MS = 5_000;

export const SIMILAR_THRESHOLD_KEY = 'similar_threshold';
/** Подобрано на 9 демо-товарах: пары одного типа 0.6–0.77, разнотипные — 0.2–0.5. */
export const DEFAULT_SIMILAR_THRESHOLD = 0.55;

const BRAND_SECTION_LIMIT = 4;
const COLLECTION_SECTION_LIMIT = 4;
const MATERIAL_SECTION_LIMIT = 6;
const SUGGEST_QUERY_LIMIT = 5;
const SUGGEST_CATEGORY_LIMIT = 5;
const SUGGEST_BRAND_LIMIT = 5;
const SUGGEST_MATERIAL_LIMIT = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

interface ParsedQuery {
  readonly meta: SearchMeta;
  readonly extracted: ExtractedQuery;
  readonly brandHits: readonly BrandSearchHit[];
  readonly taxonomy: SearchTaxonomySnapshot;
}

/** Контекст вызова поиска: владелец истории AI (этап 5.4) и запись метрик (этап 5.3). */
export interface SearchOptions {
  /** Вошедший пользователь: запрос попадает в историю AI (`ACC-22`). */
  readonly userId?: string;
  /** `false` — не писать `ai.SearchQuery` (оценка golden set в консоли качества). */
  readonly record?: boolean;
}

/**
 * Публичный API `search` (MVP §7.5, этап 5.1): разбор запроса (нормализация, транслит,
 * синонимы, опечатки, намерение, чипы атрибутов), гибрид FTS + вектор через RRF,
 * секции «Бренды / Подборки и материалы», подсказки и «похожие».
 */
@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    private readonly search: SearchRepository,
    private readonly provider: EmbeddingProvider,
    private readonly shops: ShopsService,
    private readonly settings: PlatformSettingsService,
    private readonly brands: BrandDirectoryService,
    private readonly taxonomy: SearchTaxonomyPort,
    private readonly collections: CollectionSearchPort,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async searchProducts(
    query: SearchQueryBody,
    options: SearchOptions = {},
  ): Promise<SearchResult> {
    if (query.q.length === 0) {
      throw new DomainError('VALIDATION_ERROR', 'Введите поисковый запрос', undefined, 400);
    }

    const parsed = await this.parseQuery(query.q, query.skip ?? []);
    const filters = await this.buildFilters(query, parsed);
    const shopIds = await this.shops.listActiveShopIds();
    const sections = await this.buildSections(parsed, shopIds);

    if (shopIds.length === 0) {
      const queryId = await this.recordQuery(parsed, [], options);
      return { items: [], degraded: false, meta: parsed.meta, sections, queryId };
    }

    const vector = await this.embedQuery(parsed.meta.normalized);
    let rows: SearchRow[];
    if (vector === null) {
      rows = await this.search.searchByText({
        ...filters,
        shopIds,
        query: parsed.meta.normalized,
      });
    } else {
      // Гибрид (этап 5.1): FTS и вектор считаются параллельно, ранги складывает RRF.
      const [vectorRows, textRows] = await Promise.all([
        this.search.searchByVector({ ...filters, shopIds, vector, model: this.provider.model }),
        this.search.searchByText({ ...filters, shopIds, query: parsed.meta.normalized }),
      ]);
      rows = mergeHybridResults(vectorRows, textRows, filters.limit);
    }

    // Fair exposure (`CAT-07`, `AI-F20`, этап 5.3): диверсификация брендов и квота
    // новых брендов. Поиск по названию бренда ограничения не применяет.
    const diversified = await this.diversify(rows, parsed.meta.intent === 'BRAND');
    const queryId = await this.recordQuery(parsed, diversified, options);

    return {
      items: await toSearchItems(diversified, this.shops),
      degraded: vector === null,
      meta: parsed.meta,
      sections,
      queryId,
    };
  }

  /**
   * Диверсификация выдачи (`CAT-07`, `AI-F20`, §6.3): не больше 2 товаров бренда
   * подряд и 4 в топ-24, квота 15–20 % позиций новым брендам (одобренным за 90 дней).
   * Режим наличия не штрафуется, продвижение на органику не влияет.
   */
  private async diversify(rows: readonly SearchRow[], skipBrandCaps: boolean): Promise<SearchRow[]> {
    if (rows.length <= 1) {
      return [...rows];
    }
    const newBrandShopIds = await this.brands.listNewBrandIds();
    return applyFairExposure(rows, {
      newBrandShopIds: new Set(newBrandShopIds),
      skipBrandCaps,
    });
  }

  /** Чипы с уверенностью без выдачи (`AI-F04`, этап 5.1): `GET /api/search/meta`. */
  async getMeta(query: MetaQueryBody): Promise<SearchMeta> {
    if (query.q.length === 0) {
      throw new DomainError('VALIDATION_ERROR', 'Введите поисковый запрос', undefined, 400);
    }
    const parsed = await this.parseQuery(query.q, query.skip ?? []);
    return parsed.meta;
  }

  /** Подсказки строки поиска (`AI-F02`, этап 5.1): запросы, категории, бренды, материалы. */
  async suggest(query: SuggestQueryBody): Promise<SearchSuggestResult> {
    const raw = query.q.trim();
    if (raw.length === 0) {
      return { queries: [], categories: [], brands: [], materials: [] };
    }

    const [synonyms, taxonomy] = await Promise.all([this.loadSynonyms(), this.taxonomy.snapshot()]);
    const normalized = await this.normalize(raw, synonyms);
    const [queries, categories, brands] = await Promise.all([
      this.search.findPopularQueries(normalized, SUGGEST_QUERY_LIMIT),
      this.search.findSuggestCategories(normalized, SUGGEST_CATEGORY_LIMIT),
      this.brands.searchBrands(normalized, SUGGEST_BRAND_LIMIT),
    ]);
    const materials = collectMaterialHits(taxonomy, normalized, true)
      .slice(0, SUGGEST_MATERIAL_LIMIT)
      .map((hit) => ({ code: hit.code, slug: hit.slug, value: hit.value }));

    return {
      queries,
      categories: categories.map((category) => ({ slug: category.slug, name: category.name })),
      brands: brands.map((brand) => ({ slug: brand.slug, name: brand.name })),
      materials,
    };
  }

  /** Разбор запроса: нормализация → намерение → чипы (`AI-F03`/`AI-F04`, этап 5.1). */
  private async parseQuery(raw: string, skip: readonly string[]): Promise<ParsedQuery> {
    const [synonyms, taxonomy] = await Promise.all([this.loadSynonyms(), this.taxonomy.snapshot()]);
    const normalized = await this.normalize(raw, synonyms);
    const brandHits = await this.brands.searchBrands(normalized, BRAND_SECTION_LIMIT);
    const intent = detectIntent(normalized, {
      brandMatched: brandHits.length > 0,
      materialWords: collectMaterialWords(taxonomy),
    });
    const extracted = extractQuery(normalized, taxonomy, { skip });
    return {
      meta: {
        raw,
        normalized,
        intent,
        confidence: extracted.confidence,
        chips: extracted.chips,
      },
      extracted,
      brandHits,
      taxonomy,
    };
  }

  /** Нормализация → синонимы → транслит → синонимы → опечатки через `pg_trgm`. */
  private async normalize(raw: string, synonyms: ReadonlyMap<string, string>): Promise<string> {
    const base = normalizeQuery(raw);
    const withSynonyms = applySynonyms(base, synonyms);
    const transliterated = transliterateLatinWords(withSynonyms);
    const second = applySynonyms(transliterated, synonyms);
    return this.correctTypos(second, synonyms);
  }

  /**
   * Опечатки (`AI-F08`): слова вне словаря ищутся по триграммам в `ai.SearchSynonym`.
   * Слова из словаря и канонические значения не трогаются — иначе «ваза» стала бы «вазой».
   */
  private async correctTypos(
    text: string,
    synonyms: ReadonlyMap<string, string>,
  ): Promise<string> {
    const vocabulary = new Set<string>();
    for (const [term, canonical] of synonyms) {
      vocabulary.add(term);
      vocabulary.add(canonical);
    }
    const tokens = tokenize(text);
    const unknown = tokens.filter((token) => token.length >= 4 && !vocabulary.has(token));
    if (unknown.length === 0) {
      return text;
    }
    const corrections = await this.search.findTrigramSynonyms(
      unknown,
      this.config.AI_SEARCH_TYPO_THRESHOLD,
    );
    if (corrections.size === 0) {
      return text;
    }
    return tokens.map((token) => corrections.get(token) ?? token).join(' ');
  }

  private async loadSynonyms(): Promise<Map<string, string>> {
    const rows = await this.search.findSynonyms();
    return new Map(rows.map((row) => [row.term, row.canonical]));
  }

  async getSimilar(productId: string, limit: number): Promise<SimilarResult> {
    if (!(await this.search.productExists(productId))) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }

    const model = await this.search.findEmbeddingModel(productId);
    if (!model) {
      // Вектора ещё нет: товар существует, но «похожих» на него не посчитать.
      return { items: [] };
    }

    const shopIds = await this.shops.listActiveShopIds();
    if (shopIds.length === 0) {
      return { items: [] };
    }

    const threshold = clamp(
      await this.settings.getNumber(SIMILAR_THRESHOLD_KEY, DEFAULT_SIMILAR_THRESHOLD),
      0,
      1,
    );
    // Берём с запасом: исходный бренд уступает первые 4 позиции альтернативам
    // (`PDP-15`, этап 5.2), поэтому кандидатов нужно больше, чем в ответе.
    const rows = await this.search.findSimilar({
      productId,
      model,
      threshold,
      shopIds,
      inStock: true,
      limit: limit + SIMILAR_PROTECTED_POSITIONS,
    });
    const sourceShopId = await this.search.findProductShopId(productId);
    const diversified = sourceShopId ? diversifySimilar(rows, sourceShopId) : rows;

    return { items: await toSearchItems(diversified.slice(0, limit), this.shops) };
  }

  /**
   * Фильтры выдачи: явные параметры запроса перекрывают извлечённые чипы
   * (`category`, цена, `attr[...]`), снятые чипы (`skip`) уже исключены разбором.
   */
  private async buildFilters(
    query: SearchQueryBody,
    parsed: ParsedQuery,
  ): Promise<Omit<SearchFilters, 'shopIds'>> {
    const categoryPath =
      query.category !== undefined
        ? await this.requireCategoryPath(query.category)
        : (parsed.extracted.categoryPath ?? undefined);
    const minPriceMinor = query.minPriceMinor ?? parsed.extracted.minPriceMinor ?? undefined;
    const maxPriceMinor = query.maxPriceMinor ?? parsed.extracted.maxPriceMinor ?? undefined;
    const attributes = mergeAttributeFilters(
      parsed.extracted.chips,
      resolveExplicitAttributes(query.attributes, parsed.taxonomy),
    );

    return {
      ...(categoryPath !== undefined ? { categoryPath } : {}),
      ...(minPriceMinor !== undefined ? { minPriceMinor } : {}),
      ...(maxPriceMinor !== undefined ? { maxPriceMinor } : {}),
      inStock: query.inStock === 'true',
      limit: query.limit,
      ...(attributes.length > 0 ? { attributes } : {}),
    };
  }

  /** Секции выдачи (`AI-F21`): бренды, подборки и материалы рядом с товарами. */
  private async buildSections(
    parsed: ParsedQuery,
    shopIds: readonly string[],
  ): Promise<SearchSections> {
    const collections = await this.collections.listPublished();
    const tokens = tokenize(parsed.meta.normalized);
    const visibleShops = new Set(shopIds);

    return {
      brands: parsed.brandHits
        .filter((hit) => visibleShops.size === 0 || visibleShops.has(hit.shopId))
        .slice(0, BRAND_SECTION_LIMIT)
        .map((hit) => ({
          slug: hit.slug,
          name: hit.name,
          city: hit.city,
          verified: hit.verified,
          isNew: hit.isNew,
        })),
      collections: collections
        .filter((collection) =>
          matchesTokens(`${collection.title} ${collection.description}`, tokens),
        )
        .slice(0, COLLECTION_SECTION_LIMIT)
        .map((collection) => ({
          slug: collection.slug,
          title: collection.title,
          coverUrl: collection.coverUrl,
        })),
      materials: collectMaterialHits(parsed.taxonomy, parsed.meta.normalized).slice(
        0,
        MATERIAL_SECTION_LIMIT,
      ),
    };
  }

  /**
   * Разбор запроса сохраняется с TTL (`ai.SearchQuery`, `D-15`); сбой не ломает выдачу.
   * Вошедшему запрос живёт дольше (`AI_HISTORY_TTL_DAYS`, этап 5.4) и попадает в историю AI;
   * итог выдачи (`resultCount`, бренды) пишется для метрик `ADM-33` (этап 5.3).
   */
  private async recordQuery(
    parsed: ParsedQuery,
    rows: readonly SearchRow[],
    options: SearchOptions,
  ): Promise<string | null> {
    if (options.record === false) {
      return null;
    }
    try {
      const ttlDays = options.userId
        ? this.config.AI_HISTORY_TTL_DAYS
        : this.config.AI_SEARCH_QUERY_TTL_DAYS;
      const id = await this.search.saveSearchQuery({
        userId: options.userId ?? null,
        raw: parsed.meta.raw,
        normalized: parsed.meta.normalized,
        intent: parsed.meta.intent,
        attributes: parsed.meta.chips,
        confidence: parsed.meta.confidence,
        expiresAt: new Date(Date.now() + ttlDays * DAY_MS),
      });
      await this.search.recordQueryResults(
        id,
        rows.length,
        rows.map((row) => row.shopId),
      );
      return id;
    } catch (error) {
      this.logger.warn(`не удалось сохранить разбор запроса: ${describe(error)}`);
      return null;
    }
  }

  /**
   * `null` — провайдер недоступен: вызывающий код обязан перейти на FTS.
   * Ошибку не пробрасываем: поиск без AI должен оставаться рабочим (MVP §7.5).
   */
  private async embedQuery(q: string): Promise<number[] | null> {
    try {
      const [vector] = await this.provider.embed([q], { timeoutMs: QUERY_EMBEDDING_TIMEOUT_MS });
      if (!vector || vector.length !== this.provider.dimensions) {
        throw new Error(
          `EMBEDDING_DIMENSION_MISMATCH: ожидалось ${this.provider.dimensions}, получено ${vector?.length ?? 0}`,
        );
      }
      return vector;
    } catch (error) {
      this.logger.warn(`вектор запроса недоступен, выдача по словам: ${describe(error)}`);
      return null;
    }
  }

  private async requireCategoryPath(slug: string): Promise<string> {
    const path = await this.search.findCategoryPath(slug);
    if (!path) {
      throw DomainError.notFound('CATEGORY_NOT_FOUND', 'Категория не найдена');
    }
    return path;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Чипы-атрибуты + явные `attr[...]`: явный параметр перекрывает чип того же кода. */
function mergeAttributeFilters(
  chips: readonly SearchChip[],
  explicit: ReadonlyMap<string, readonly string[]>,
): SearchAttributeFilter[] {
  const byCode = new Map<string, string[]>();
  for (const chip of chips) {
    if (chip.kind !== 'ATTRIBUTE') {
      continue;
    }
    byCode.set(
      chip.code,
      chip.values.map((value) => value.slug),
    );
  }
  for (const [code, values] of explicit) {
    byCode.set(code, [...values]);
  }
  return [...byCode.entries()].map(([code, values]) => ({ code, values }));
}

/**
 * Явные `attr[<код>]` проверяются по живому словарю (этап 5.1): только активные
 * фильтруемые определения `SELECT`/`MULTISELECT` и активные опции. Ошибка — `422`.
 */
function resolveExplicitAttributes(
  explicit: Readonly<Record<string, readonly string[]>>,
  taxonomy: SearchTaxonomySnapshot,
): Map<string, string[]> {
  const definitions = new Map(
    taxonomy.definitions
      .filter((definition) => definition.isFilterable)
      .map((definition) => [definition.code, definition]),
  );
  const result = new Map<string, string[]>();
  const problems: { code: string; reason: string }[] = [];

  for (const [code, rawValues] of Object.entries(explicit)) {
    const definition = definitions.get(code);
    if (!definition) {
      problems.push({ code, reason: 'UNKNOWN' });
      continue;
    }
    if (definition.type !== 'SELECT' && definition.type !== 'MULTISELECT') {
      problems.push({ code, reason: 'UNSUPPORTED_TYPE' });
      continue;
    }
    const values = [
      ...new Set(
        rawValues
          .flatMap((value) => value.split(','))
          .map((value) => value.trim())
          .filter((value) => value.length > 0),
      ),
    ];
    if (values.length === 0) {
      problems.push({ code, reason: 'EMPTY' });
      continue;
    }
    const valid = values.filter((value) =>
      definition.options.some((option) => option.slug === value),
    );
    if (valid.length !== values.length) {
      problems.push({ code, reason: 'VALUE_INVALID' });
      continue;
    }
    result.set(code, valid);
  }

  if (problems.length > 0) {
    throw DomainError.validation('VALIDATION_ERROR', 'Фильтр по характеристикам содержит ошибки', {
      attributes: problems.sort((left, right) => left.code.localeCompare(right.code)),
    });
  }
  return result;
}

/** Материалы для секции «Подборки и материалы»: опции определений «Материал» с товарами. */
function collectMaterialHits(
  taxonomy: SearchTaxonomySnapshot,
  normalized: string,
  prefix = false,
): SearchMaterialSectionItem[] {
  const tokens = tokenize(normalized);
  const tokenStems = tokens.map(stemWord);
  const hits: SearchMaterialSectionItem[] = [];
  for (const definition of taxonomy.definitions) {
    const isMaterial = definition.code === 'material' || /материал/iu.test(definition.name);
    if (!isMaterial) {
      continue;
    }
    for (const option of definition.options) {
      if (option.productCount <= 0) {
        continue;
      }
      const matched =
        optionMatchConfidence(tokens, tokenStems, option) > 0 ||
        (prefix && optionMatchesPrefix(option, tokens));
      if (!matched) {
        continue;
      }
      hits.push({
        code: definition.code,
        slug: option.slug,
        value: option.value,
        productCount: option.productCount,
      });
    }
  }
  return hits;
}

/** Подсказки (`AI-F02`): «керам» находит материал «Керамика» по началу слова. */
function optionMatchesPrefix(option: SearchTaxonomyOption, tokens: readonly string[]): boolean {
  for (const raw of [option.value, ...option.synonyms]) {
    const term = normalizeQuery(raw);
    if (term.length === 0) {
      continue;
    }
    if (tokens.some((token) => token.length >= 3 && term.startsWith(token))) {
      return true;
    }
  }
  return false;
}

/** Совпадение текста с запросом по основам слов: подборки ищутся по названию и описанию. */
function matchesTokens(text: string, tokens: readonly string[]): boolean {
  if (tokens.length === 0) {
    return false;
  }
  const haystack = tokenize(normalizeQuery(text)).map((word) => stemWord(word).slice(0, 4));
  return tokens.some((token) => {
    const prefix = stemWord(token).slice(0, 4);
    return prefix.length >= 3 && haystack.includes(prefix);
  });
}

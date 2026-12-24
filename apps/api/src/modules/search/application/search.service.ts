import { Injectable, Logger } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { PlatformSettingsService } from '../../platform/index.js';
import { ShopsService } from '../../shops/index.js';
import { EmbeddingProvider } from '../domain/ports/embedding-provider.port.js';
import type {
  SearchFilters,
  SearchResult,
  SearchRow,
  SimilarResult,
} from '../domain/search-result.entity.js';
import { SearchRepository } from '../domain/search.repository.js';
import { toSearchItems } from './search-items.js';
import type { SearchQueryBody } from './dto/search.query.js';

/** Поиск не должен ждать столько же, сколько воркер: иначе UI «висит» (MVP §7.5). */
const QUERY_EMBEDDING_TIMEOUT_MS = 5_000;

export const SIMILAR_THRESHOLD_KEY = 'similar_threshold';
/** Подобрано на 9 демо-товарах: пары одного типа 0.6–0.77, разнотипные — 0.2–0.5. */
export const DEFAULT_SIMILAR_THRESHOLD = 0.55;

/**
 * Публичный API `search` (MVP §7.5): векторная выдача с деградацией до FTS и
 * «похожие» по сохранённому вектору. Модель в «похожих» не вызывается.
 */
@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    private readonly search: SearchRepository,
    private readonly provider: EmbeddingProvider,
    private readonly shops: ShopsService,
    private readonly settings: PlatformSettingsService,
  ) {}

  async searchProducts(query: SearchQueryBody): Promise<SearchResult> {
    if (query.q.length === 0) {
      throw new DomainError('VALIDATION_ERROR', 'Введите поисковый запрос', undefined, 400);
    }

    const shopIds = await this.shops.listActiveShopIds();
    if (shopIds.length === 0) {
      return { items: [], degraded: false };
    }

    const categoryPath =
      query.category === undefined ? undefined : await this.requireCategoryPath(query.category);
    const filters: SearchFilters = {
      shopIds,
      ...(categoryPath !== undefined ? { categoryPath } : {}),
      ...(query.minPriceMinor !== undefined ? { minPriceMinor: query.minPriceMinor } : {}),
      ...(query.maxPriceMinor !== undefined ? { maxPriceMinor: query.maxPriceMinor } : {}),
      inStock: query.inStock === 'true',
      limit: query.limit,
    };

    const vector = await this.embedQuery(query.q);
    let rows: SearchRow[];
    if (vector === null) {
      rows = await this.search.searchByText({ ...filters, query: query.q });
    } else {
      // Товары без вектора иначе не найти, пока их не обработал воркер: их текстовые
      // совпадения добавляем к векторной выдаче первыми, затем обрезаем по limit.
      const [vectorRows, plainRows] = await Promise.all([
        this.search.searchByVector({ ...filters, vector, model: this.provider.model }),
        this.search.searchByText({
          ...filters,
          query: query.q,
          withoutEmbeddingModel: this.provider.model,
        }),
      ]);
      rows = [...plainRows, ...vectorRows].slice(0, filters.limit);
    }

    return { items: await toSearchItems(rows, this.shops), degraded: vector === null };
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
    const rows = await this.search.findSimilar({
      productId,
      model,
      threshold,
      shopIds,
      inStock: true,
      limit,
    });

    return { items: await toSearchItems(rows, this.shops) };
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

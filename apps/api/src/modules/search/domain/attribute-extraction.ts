import type {
  SearchTaxonomyCategory,
  SearchTaxonomyDefinition,
  SearchTaxonomyOption,
  SearchTaxonomySnapshot,
} from '../../../shared/kernel/catalog/search-taxonomy.port.js';
import { normalizeQuery, stemWord, tokenize } from './query-normalization.js';

/**
 * Извлечение атрибутов из запроса (`AI-F04`, PRODUCT_MAP §6.2): категория, цена и
 * значения словаря характеристик. Каждый чип редактируем: пользователь видит его
 * и может снять (`skip`) или заменить явным параметром запроса.
 */
export type ChipKind = 'CATEGORY' | 'ATTRIBUTE' | 'PRICE';

export interface ChipValue {
  readonly slug: string;
  readonly value: string;
}

export interface SearchChip {
  readonly kind: ChipKind;
  /** Код определения для `ATTRIBUTE`; `category` и `price` — для остальных. */
  readonly code: string;
  readonly name: string;
  readonly values: readonly ChipValue[];
  readonly confidence: number;
}

export interface ExtractedQuery {
  readonly chips: readonly SearchChip[];
  readonly categorySlug: string | null;
  readonly categoryPath: string | null;
  readonly minPriceMinor: number | null;
  readonly maxPriceMinor: number | null;
  /** Средняя уверенность чипов; `0` — запрос не разобран. */
  readonly confidence: number;
}

export const CATEGORY_CHIP_CODE = 'category';
export const PRICE_CHIP_CODE = 'price';

export interface ExtractOptions {
  /** Коды чипов, которые пользователь снял: `category`, `price` или код определения. */
  readonly skip?: readonly string[];
}

export interface PriceConstraint {
  readonly minPriceMinor: number | null;
  readonly maxPriceMinor: number | null;
  readonly confidence: number;
}

const NUM = '(\\d+(?:[ \\u00a0]\\d{3})*(?:[.,]\\d+)?)';
const SUFFIX = '(?:\\s*(к|k|тыс[а-я]*|руб[а-я]*|₽|р))?';
const AMOUNT = `${NUM}${SUFFIX}`;

const RANGE_RE = new RegExp(`(?:^|\\s)от\\s+${AMOUNT}\\s+до\\s+${AMOUNT}(?=\\s|$)`, 'u');
const MAX_RE = new RegExp(
  `(?:^|\\s)(?:до|дешевле|не дороже|бюджет|максимум)\\s+${AMOUNT}(?=\\s|$)`,
  'u',
);
const MIN_RE = new RegExp(`(?:^|\\s)(?:от|дороже|минимум)\\s+${AMOUNT}(?=\\s|$)`, 'u');
const CURRENCY_RE = new RegExp(
  `(?:^|\\s)${NUM}\\s*(к|k|тыс[а-я]*|руб[а-я]*|₽|р)(?=\\s|$)`,
  'u',
);

/** «до 100» → 10 000 копеек; «10к» → 1 000 000 копеек. */
export function parsePriceConstraint(text: string): PriceConstraint {
  const range = RANGE_RE.exec(text);
  if (range) {
    const min = parseAmount(range[1] ?? '', range[2]);
    const max = parseAmount(range[3] ?? '', range[4]);
    if (min !== null && max !== null && min <= max) {
      return { minPriceMinor: min, maxPriceMinor: max, confidence: 0.95 };
    }
  }
  const maxMatch = MAX_RE.exec(text);
  if (maxMatch) {
    const max = parseAmount(maxMatch[1] ?? '', maxMatch[2]);
    if (max !== null) {
      return { minPriceMinor: null, maxPriceMinor: max, confidence: 0.9 };
    }
  }
  const minMatch = MIN_RE.exec(text);
  if (minMatch) {
    const min = parseAmount(minMatch[1] ?? '', minMatch[2]);
    if (min !== null) {
      return { minPriceMinor: min, maxPriceMinor: null, confidence: 0.9 };
    }
  }
  const currency = CURRENCY_RE.exec(text);
  if (currency) {
    const max = parseAmount(currency[1] ?? '', currency[2]);
    if (max !== null) {
      return { minPriceMinor: null, maxPriceMinor: max, confidence: 0.75 };
    }
  }
  return { minPriceMinor: null, maxPriceMinor: null, confidence: 0 };
}

/** Слова материалов: значения и синонимы определений «Материал» (для намерения `MATERIAL`). */
export function collectMaterialWords(taxonomy: SearchTaxonomySnapshot): string[] {
  const words = new Set<string>();
  for (const definition of taxonomy.definitions) {
    const isMaterial = definition.code === 'material' || /материал/iu.test(definition.name);
    if (!isMaterial) {
      continue;
    }
    for (const option of definition.options) {
      for (const term of [option.value, ...option.synonyms]) {
        const normalized = normalizeQuery(term);
        if (normalized.length === 0) {
          continue;
        }
        words.add(normalized);
        for (const token of tokenize(normalized)) {
          words.add(token);
        }
      }
    }
  }
  return [...words];
}

export function extractQuery(
  normalized: string,
  taxonomy: SearchTaxonomySnapshot,
  options: ExtractOptions = {},
): ExtractedQuery {
  const skip = new Set(options.skip ?? []);
  const tokens = tokenize(normalized);
  const tokenStems = tokens.map(stemWord);
  const chips: SearchChip[] = [];

  const price = parsePriceConstraint(normalized);
  const priceSkipped = skip.has(PRICE_CHIP_CODE);
  if (!priceSkipped && (price.minPriceMinor !== null || price.maxPriceMinor !== null)) {
    chips.push({
      kind: 'PRICE',
      code: PRICE_CHIP_CODE,
      name: 'Цена',
      values: priceChipValues(price),
      confidence: price.confidence,
    });
  }

  const category = skip.has(CATEGORY_CHIP_CODE)
    ? null
    : matchCategory(tokens, tokenStems, taxonomy.categories);
  if (category) {
    chips.push({
      kind: 'CATEGORY',
      code: CATEGORY_CHIP_CODE,
      name: 'Категория',
      values: [{ slug: category.category.slug, value: category.category.name }],
      confidence: category.confidence,
    });
  }

  for (const chip of matchAttributeChips(tokens, tokenStems, taxonomy.definitions, skip)) {
    chips.push(chip);
  }

  const confidence =
    chips.length === 0
      ? 0
      : round2(chips.reduce((sum, chip) => sum + chip.confidence, 0) / chips.length);

  return {
    chips,
    categorySlug: category?.category.slug ?? null,
    categoryPath: category?.category.path ?? null,
    minPriceMinor: priceSkipped ? null : price.minPriceMinor,
    maxPriceMinor: priceSkipped ? null : price.maxPriceMinor,
    confidence,
  };
}

interface CategoryMatch {
  readonly category: SearchTaxonomyCategory;
  readonly confidence: number;
}

function matchCategory(
  tokens: readonly string[],
  tokenStems: readonly string[],
  categories: readonly SearchTaxonomyCategory[],
): CategoryMatch | null {
  let best: CategoryMatch | null = null;
  let bestIndex = Number.POSITIVE_INFINITY;
  let bestWords = 0;
  for (const category of categories) {
    const nameTokens = tokenize(normalizeQuery(category.name));
    if (nameTokens.length === 0) {
      continue;
    }
    const nameStems = nameTokens.map(stemWord);
    if (!nameStems.every((stem) => tokenStems.includes(stem))) {
      continue;
    }
    // Главное слово запроса обычно первое: «чашка керамическая» — это «Чашки»,
    // а не «Керамика». При равной позиции выигрывает более длинное название.
    const firstIndex = tokenStems.indexOf(nameStems[0] as string);
    const exact = nameTokens.length === 1 && tokens.includes(nameTokens[0] ?? '');
    const confidence = exact ? 0.95 : 0.85;
    const better =
      best === null ||
      firstIndex < bestIndex ||
      (firstIndex === bestIndex && nameTokens.length > bestWords);
    if (better) {
      best = { category, confidence };
      bestIndex = firstIndex;
      bestWords = nameTokens.length;
    }
  }
  return best;
}

function matchAttributeChips(
  tokens: readonly string[],
  tokenStems: readonly string[],
  definitions: readonly SearchTaxonomyDefinition[],
  skip: ReadonlySet<string>,
): SearchChip[] {
  const byCode = new Map<
    string,
    {
      definition: SearchTaxonomyDefinition;
      options: Map<string, { option: SearchTaxonomyOption; confidence: number }>;
    }
  >();

  for (const definition of definitions) {
    if (!definition.isFilterable || skip.has(definition.code)) {
      continue;
    }
    if (definition.type !== 'SELECT' && definition.type !== 'MULTISELECT') {
      continue;
    }
    for (const option of definition.options) {
      const confidence = optionMatchConfidence(tokens, tokenStems, option);
      if (confidence <= 0) {
        continue;
      }
      const entry = byCode.get(definition.code) ?? { definition, options: new Map() };
      const existing = entry.options.get(option.slug);
      if (!existing || existing.confidence < confidence) {
        entry.options.set(option.slug, { option, confidence });
      }
      byCode.set(definition.code, entry);
    }
  }

  const chips: SearchChip[] = [];
  for (const [code, entry] of byCode) {
    const matched = [...entry.options.values()];
    chips.push({
      kind: 'ATTRIBUTE',
      code,
      name: entry.definition.name,
      values: matched.map((item) => ({ slug: item.option.slug, value: item.option.value })),
      confidence: Math.max(...matched.map((item) => item.confidence)),
    });
  }
  return chips;
}

/** Уверенность совпадения опции с запросом: `0` — не совпало. */
export function optionMatchConfidence(
  tokens: readonly string[],
  tokenStems: readonly string[],
  option: SearchTaxonomyOption,
): number {
  let best = 0;
  for (const raw of [option.value, ...option.synonyms]) {
    const term = normalizeQuery(raw);
    if (term.length === 0) {
      continue;
    }
    const termTokens = tokenize(term);
    if (termTokens.length === 1) {
      const word = termTokens[0] as string;
      if (tokens.includes(word)) {
        best = Math.max(best, 0.95);
        continue;
      }
      if (word.length >= 3) {
        const stem = stemWord(word);
        if (stem.length >= 3 && tokenStems.includes(stem)) {
          best = Math.max(best, 0.8);
        }
      }
      continue;
    }
    const termStems = termTokens.map(stemWord);
    if (termStems.every((stem) => tokenStems.includes(stem))) {
      best = Math.max(best, 0.9);
    }
  }
  if (best === 0 && option.slug.length >= 3 && tokens.includes(option.slug)) {
    best = 0.85;
  }
  return best;
}

function priceChipValues(price: PriceConstraint): ChipValue[] {
  const values: ChipValue[] = [];
  if (price.minPriceMinor !== null) {
    values.push({ slug: 'min', value: `от ${formatRub(price.minPriceMinor)}` });
  }
  if (price.maxPriceMinor !== null) {
    values.push({ slug: 'max', value: `до ${formatRub(price.maxPriceMinor)}` });
  }
  return values;
}

function formatRub(minor: number): string {
  return `${Math.round(minor / 100)} ₽`;
}

function parseAmount(numRaw: string, suffix: string | undefined): number | null {
  const cleaned = numRaw.replace(/[ \u00a0]/g, '').replace(',', '.');
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value <= 0) {
    return null;
  }
  const multiplier = suffix !== undefined && /^(к|k|тыс)/u.test(suffix) ? 1000 : 1;
  const rub = Math.round(value * multiplier);
  if (rub <= 0 || rub > 100_000_000) {
    return null;
  }
  return rub * 100;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

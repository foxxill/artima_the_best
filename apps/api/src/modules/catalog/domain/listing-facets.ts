import type { ProductAvailabilityMode } from './product.entity.js';

/**
 * Фасеты листинга (этап 4.2, `CAT-02`/`CAT-03`/`CAT-06`): счётчики по категориям,
 * брендам, городам, режиму наличия, сроку отправки и опциям характеристик.
 * Считаются по тому же набору фильтров, что и выдача, — цифры всегда сходятся с сеткой.
 */

/** Порог «отправка в течение N дней»: фиксированные корзины фасета. */
export const LEAD_DAYS_BUCKETS = [1, 3, 7, 14, 30] as const;

/** Срок отправки товара: `leadTimeDays`, затем максимум изготовления, иначе 0 дней. */
export function effectiveLeadDays(product: {
  readonly leadTimeDays: number | null;
  readonly productionDaysMax: number | null;
}): number {
  return product.leadTimeDays ?? product.productionDaysMax ?? 0;
}

/** Корзина фасета: ближайший порог, `null` — дольше последнего порога. */
export function leadDaysBucket(days: number): number | null {
  for (const bucket of LEAD_DAYS_BUCKETS) {
    if (days <= bucket) {
      return bucket;
    }
  }
  return null;
}

export interface ListingCategoryFacet {
  readonly slug: string;
  readonly name: string;
  readonly count: number;
}

/** Счётчик по бренду: имя и город добавляет сервис через публичный API `shops`. */
export interface ListingBrandFacet {
  readonly shopId: string;
  readonly count: number;
}

export interface ListingAvailabilityFacet {
  readonly mode: ProductAvailabilityMode;
  readonly count: number;
}

export interface ListingLeadDaysFacet {
  /** Порог в днях; `null` — дольше последней корзины (`> 30`). */
  readonly maxDays: number | null;
  readonly count: number;
}

export interface ListingAttributeFacetRow {
  readonly definitionId: string;
  readonly optionId: string;
  readonly count: number;
}

/** Сырые фасеты из SQL: подписи и города добавляет сервис по словарю и `shops`. */
export interface ListingFacetsRaw {
  readonly categories: readonly ListingCategoryFacet[];
  readonly availability: readonly ListingAvailabilityFacet[];
  readonly leadDays: readonly ListingLeadDaysFacet[];
  readonly attributes: readonly ListingAttributeFacetRow[];
}

export const EMPTY_LISTING_FACETS: ListingFacetsRaw = {
  categories: [],
  availability: [],
  leadDays: [],
  attributes: [],
};

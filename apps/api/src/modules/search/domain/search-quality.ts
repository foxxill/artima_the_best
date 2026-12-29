/**
 * Метрики качества поиска (`ADM-33`, `AI-A04`, PRODUCT_MAP §6.5, этап 5.3):
 * zero-result rate, доля «не то», распределение показов по брендам, доля новых
 * брендов и концентрация показов. Чистые функции — считаются по сырым счётчикам
 * из `ai.SearchQuery` и `ai.SearchFeedback`.
 */
export interface SearchQualityBrandShare {
  readonly shopId: string;
  readonly impressions: number;
  readonly share: number;
  readonly isNewBrand: boolean;
}

export interface SearchQualityTopQuery {
  readonly query: string;
  readonly count: number;
  readonly zeroResult: number;
}

export interface SearchQualityReasonShare {
  readonly reason: string;
  readonly count: number;
}

export interface SearchQualityMetrics {
  readonly queries: number;
  readonly zeroResultQueries: number;
  readonly zeroResultRate: number;
  readonly feedbackTotal: number;
  readonly feedbackUseful: number;
  readonly feedbackNotRelevant: number;
  readonly notRelevantRate: number;
  readonly impressions: number;
  readonly newBrandShare: number;
  readonly concentration: number;
  readonly brands: readonly SearchQualityBrandShare[];
  readonly topQueries: readonly SearchQualityTopQuery[];
  readonly topReasons: readonly SearchQualityReasonShare[];
}

/** Доля части от целого в диапазоне [0, 1]; пустой знаменатель — `0`. */
export function share(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0 || part <= 0) {
    return 0;
  }
  return Math.min(part / total, 1);
}

/**
 * Концентрация показов: доля топ-10 % брендов (не меньше одного) в общем числе
 * показов. Рост — сигнал аудита экспозиции (§6.3).
 */
export function concentrationShare(counts: readonly number[]): number {
  const positive = counts.filter((count) => count > 0).sort((left, right) => right - left);
  const total = positive.reduce((sum, count) => sum + count, 0);
  if (total === 0) {
    return 0;
  }
  const top = Math.max(1, Math.ceil(positive.length * 0.1));
  const head = positive.slice(0, top).reduce((sum, count) => sum + count, 0);
  return share(head, total);
}

/** Распределение показов по брендам: по убыванию показов, затем по `shopId`. */
export function buildBrandShares(
  impressionsByShop: ReadonlyMap<string, number>,
  newBrandIds: ReadonlySet<string>,
): SearchQualityBrandShare[] {
  const total = [...impressionsByShop.values()].reduce((sum, count) => sum + count, 0);
  return [...impressionsByShop.entries()]
    .filter(([, impressions]) => impressions > 0)
    .map(([shopId, impressions]) => ({
      shopId,
      impressions,
      share: share(impressions, total),
      isNewBrand: newBrandIds.has(shopId),
    }))
    .sort((left, right) =>
      right.impressions === left.impressions
        ? left.shopId.localeCompare(right.shopId)
        : right.impressions - left.impressions,
    );
}

/** Доля показов новых брендов (`CAT-07`, цель пилота ≥ 15 %). */
export function newBrandShare(brands: readonly SearchQualityBrandShare[]): number {
  const total = brands.reduce((sum, brand) => sum + brand.impressions, 0);
  const fresh = brands
    .filter((brand) => brand.isNewBrand)
    .reduce((sum, brand) => sum + brand.impressions, 0);
  return share(fresh, total);
}

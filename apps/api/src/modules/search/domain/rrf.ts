import type { SearchRow } from './search-result.entity.js';

/** Стандартная константа RRF: сглаживает вклад первых позиций. */
export const RRF_K = 60;

/**
 * Reciprocal Rank Fusion гибридной выдачи (`AI-F03`, этап 5.1): складывает вклады
 * рангов FTS и векторного поиска. Товар, найденный обоими способами, поднимается
 * выше товара, найденного только одним; `score` строки — итоговая RRF-оценка.
 */
export function mergeHybridResults(
  vectorRows: readonly SearchRow[],
  textRows: readonly SearchRow[],
  limit: number,
): SearchRow[] {
  const scores = new Map<string, number>();
  const rows = new Map<string, SearchRow>();

  const add = (list: readonly SearchRow[]): void => {
    list.forEach((row, index) => {
      const contribution = 1 / (RRF_K + index + 1);
      scores.set(row.productId, (scores.get(row.productId) ?? 0) + contribution);
      if (!rows.has(row.productId)) {
        rows.set(row.productId, row);
      }
    });
  };

  add(vectorRows);
  add(textRows);

  return [...rows.values()]
    .map((row) => ({ ...row, score: scores.get(row.productId) ?? 0 }))
    .sort(compareRows)
    .slice(0, limit);
}

function compareRows(left: SearchRow, right: SearchRow): number {
  if (right.score !== left.score) {
    return right.score - left.score;
  }
  const leftTime = left.publishedAt?.getTime() ?? Number.NEGATIVE_INFINITY;
  const rightTime = right.publishedAt?.getTime() ?? Number.NEGATIVE_INFINITY;
  if (leftTime !== rightTime) {
    return leftTime < rightTime ? 1 : -1;
  }
  return left.productId.localeCompare(right.productId);
}

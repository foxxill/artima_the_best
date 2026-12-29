/**
 * `NDCG@k` на golden set (`AI-A04`, `ADM-33`, PRODUCT_MAP §6.5, этап 5.3): качество
 * топа выдачи по ручной разметке. Релевантность товара — его позиция в `expectedIds`
 * (первый ожидаемый товар важнее второго), поэтому оценка = `expectedIds.length - index`.
 * Пустая разметка или пустая выдача дают `0`.
 */
export const NDCG_K = 10;

export function ndcgAtK(
  actualIds: readonly string[],
  expectedIds: readonly string[],
  k = NDCG_K,
): number {
  if (expectedIds.length === 0 || k <= 0) {
    return 0;
  }
  const grades = new Map<string, number>();
  expectedIds.forEach((id, index) => {
    if (!grades.has(id)) {
      grades.set(id, expectedIds.length - index);
    }
  });

  const ideal = expectedIds.slice(0, k).map((id) => grades.get(id) ?? 0);
  const idealDcg = dcg(ideal);
  if (idealDcg === 0) {
    return 0;
  }
  const actual = actualIds.slice(0, k).map((id) => grades.get(id) ?? 0);
  return clamp01(dcg(actual) / idealDcg);
}

/** Средний `NDCG@k` по размеченным запросам; запросы без разметки не учитываются. */
export function averageNdcg(
  entries: readonly { readonly actualIds: readonly string[]; readonly expectedIds: readonly string[] }[],
  k = NDCG_K,
): number | null {
  const scored = entries.filter((entry) => entry.expectedIds.length > 0);
  if (scored.length === 0) {
    return null;
  }
  const total = scored.reduce((sum, entry) => sum + ndcgAtK(entry.actualIds, entry.expectedIds, k), 0);
  return clamp01(total / scored.length);
}

function dcg(grades: readonly number[]): number {
  return grades.reduce((sum, grade, index) => {
    if (grade <= 0) {
      return sum;
    }
    return sum + (2 ** grade - 1) / Math.log2(index + 2);
  }, 0);
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(Math.max(value, 0), 1);
}

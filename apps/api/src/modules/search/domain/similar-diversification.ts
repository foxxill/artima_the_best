/**
 * «Похожие» (`PDP-15`, `AI-04`, PRODUCT_MAP §6.2, этап 5.2): исходный бренд
 * исключается из первых четырёх позиций, если есть релевантные альтернативы.
 * Порядок остальных товаров сохраняется — диверсификация не меняет ранжирование,
 * а только освобождает верх выдачи для других брендов.
 */
export const SIMILAR_PROTECTED_POSITIONS = 4;

export function diversifySimilar<T extends { readonly shopId: string }>(
  rows: readonly T[],
  sourceShopId: string,
  protectedPositions = SIMILAR_PROTECTED_POSITIONS,
): T[] {
  const head: T[] = [];
  const placed = new Set<T>();
  for (const row of rows) {
    if (head.length >= protectedPositions) {
      break;
    }
    if (row.shopId !== sourceShopId) {
      head.push(row);
      placed.add(row);
    }
  }
  // Альтернатив меньше, чем защищённых позиций: свой бренд добирает остаток.
  if (head.length === 0) {
    return [...rows];
  }
  return [...head, ...rows.filter((row) => !placed.has(row))];
}

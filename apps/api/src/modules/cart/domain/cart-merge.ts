import { MAX_CART_ITEM_QTY } from './cart.entity.js';

/** Позиция гостевой корзины, участвующая в слиянии (`CRT-05`). */
export interface MergeSource {
  readonly variantId: string;
  readonly qty: number;
}

/** План слияния: сколько гостевых единиц переносим и до какого предела. */
export interface MergePlanEntry {
  readonly variantId: string;
  readonly guestQty: number;
  readonly maxQty: number;
}

/**
 * Сколько получится после слияния: дубли суммируются в пределах остатка.
 * `maxQty` уже учитывает лимит 10, остаток и правило единственного экземпляра.
 */
export function mergedQty(existingQty: number, guestQty: number, maxQty: number): number {
  const limit = Math.max(0, maxQty);
  return Math.min(Math.max(0, existingQty) + Math.max(0, guestQty), limit);
}

/**
 * План слияния гостевой корзины в пользовательскую: позиции без остатка
 * (`maxQty < 1`) не переносятся, остальные — с пределом количества.
 */
export function planCartMerge(
  guestItems: readonly MergeSource[],
  limits: ReadonlyMap<string, number>,
): MergePlanEntry[] {
  const plan: MergePlanEntry[] = [];
  for (const item of guestItems) {
    const maxQty = limits.get(item.variantId) ?? 0;
    if (maxQty < 1 || item.qty < 1) {
      continue;
    }
    plan.push({ variantId: item.variantId, guestQty: item.qty, maxQty });
  }
  return plan;
}

/** Предел количества для позиции: лимит корзины, остаток и режим наличия. */
export function cartItemLimit(
  availableQty: number | null,
  availabilityMode: string,
): number {
  const stockLimit = availableQty === null ? MAX_CART_ITEM_QTY : Math.min(availableQty, MAX_CART_ITEM_QTY);
  const modeLimit = availabilityMode === 'ONE_OF_A_KIND' ? 1 : MAX_CART_ITEM_QTY;
  return Math.max(0, Math.min(stockLimit, modeLimit));
}

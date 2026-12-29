import { describe, expect, it } from 'vitest';
import { cartItemLimit, mergedQty, planCartMerge } from './cart-merge.js';

describe('cart-merge', () => {
  it('суммирует дубли в пределах остатка', () => {
    expect(mergedQty(2, 3, 10)).toBe(5);
    expect(mergedQty(2, 3, 4)).toBe(4);
    expect(mergedQty(0, 1, 1)).toBe(1);
  });

  it('не даёт отрицательного количества и нулевого предела', () => {
    expect(mergedQty(0, 0, 0)).toBe(0);
    expect(mergedQty(-1, 2, 10)).toBe(2);
    expect(mergedQty(5, 5, -3)).toBe(0);
  });

  it('план слияния пропускает позиции без остатка', () => {
    const limits = new Map<string, number>([
      ['v1', 4],
      ['v2', 0],
      ['v3', 10],
    ]);

    expect(
      planCartMerge(
        [
          { variantId: 'v1', qty: 3 },
          { variantId: 'v2', qty: 1 },
          { variantId: 'v3', qty: 2 },
          { variantId: 'v4', qty: 1 },
        ],
        limits,
      ),
    ).toEqual([
      { variantId: 'v1', guestQty: 3, maxQty: 4 },
      { variantId: 'v3', guestQty: 2, maxQty: 10 },
    ]);
  });

  it('предел позиции учитывает лимит корзины, остаток и единственный экземпляр', () => {
    expect(cartItemLimit(null, 'IN_STOCK')).toBe(10);
    expect(cartItemLimit(3, 'IN_STOCK')).toBe(3);
    expect(cartItemLimit(50, 'IN_STOCK')).toBe(10);
    expect(cartItemLimit(5, 'ONE_OF_A_KIND')).toBe(1);
    expect(cartItemLimit(0, 'IN_STOCK')).toBe(0);
  });
});

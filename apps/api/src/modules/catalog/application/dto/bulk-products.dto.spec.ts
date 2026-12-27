import { describe, expect, it } from 'vitest';
import { BULK_PRODUCTS_LIMIT, bulkProductsSchema } from './bulk-products.dto.js';

const productId = '00000000-0000-7000-8000-000000000001';
const categoryId = '00000000-0000-7000-8000-000000000002';

describe('bulkProductsSchema', () => {
  it('принимает patch', () => {
    const result = bulkProductsSchema.safeParse({
      productIds: [productId],
      patch: { isHidden: true, leadTimeDays: 0, categoryId },
    });

    expect(result.success).toBe(true);
  });

  it('принимает action', () => {
    const result = bulkProductsSchema.safeParse({
      productIds: [productId],
      action: 'publish',
    });

    expect(result.success).toBe(true);
  });

  it('требует ровно одно из полей patch или action', () => {
    const both = bulkProductsSchema.safeParse({
      productIds: [productId],
      patch: { isHidden: false },
      action: 'archive',
    });
    const neither = bulkProductsSchema.safeParse({ productIds: [productId] });

    expect(both.success).toBe(false);
    expect(neither.success).toBe(false);
  });

  it('отклоняет пустой patch и срок вне 0–60', () => {
    expect(
      bulkProductsSchema.safeParse({ productIds: [productId], patch: {} }).success,
    ).toBe(false);
    expect(
      bulkProductsSchema.safeParse({
        productIds: [productId],
        patch: { leadTimeDays: 61 },
      }).success,
    ).toBe(false);
  });

  it(`ограничивает пачку ${BULK_PRODUCTS_LIMIT} товарами и требует непустой список`, () => {
    const tooMany = Array.from({ length: BULK_PRODUCTS_LIMIT + 1 }, () => productId);

    expect(
      bulkProductsSchema.safeParse({ productIds: tooMany, action: 'publish' }).success,
    ).toBe(false);
    expect(bulkProductsSchema.safeParse({ productIds: [], action: 'publish' }).success).toBe(false);
  });
});

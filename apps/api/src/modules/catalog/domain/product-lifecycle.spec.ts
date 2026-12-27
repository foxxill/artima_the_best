import { describe, expect, it } from 'vitest';
import {
  archivePath,
  describeProductGone,
  isArchiveVisible,
  isProductSold,
  isSoldOutOneOfAKind,
  type ProductLifecycleFields,
  type ProductLifecycleVariant,
} from './product-lifecycle.js';

const PRODUCT_ID = '0193a5b2-0000-7000-8000-000000000001';

function product(overrides: Partial<ProductLifecycleFields> = {}): ProductLifecycleFields {
  return {
    id: PRODUCT_ID,
    slug: 'pled-krupnoy-vyazki',
    status: 'ARCHIVED',
    publishedAt: new Date('2026-12-01T10:00:00.000Z'),
    moderationHiddenAt: null,
    availabilityMode: 'ONE_OF_A_KIND',
    salesCount: 1,
    ...overrides,
  };
}

function variant(overrides: Partial<ProductLifecycleVariant> = {}): ProductLifecycleVariant {
  return { stockQty: 0, reservedQty: 0, isActive: true, ...overrides };
}

describe('архивная страница (PUB-30)', () => {
  it('видна у архивного товара, который был на витрине', () => {
    expect(isArchiveVisible(product())).toBe(true);
  });

  it('не видна у черновика и опубликованного товара', () => {
    expect(isArchiveVisible(product({ status: 'DRAFT' }))).toBe(false);
    expect(isArchiveVisible(product({ status: 'PUBLISHED' }))).toBe(false);
  });

  it('не видна у товара, который никогда не публиковался', () => {
    expect(isArchiveVisible(product({ publishedAt: null }))).toBe(false);
  });

  it('не видна у скрытого модератором', () => {
    expect(isArchiveVisible(product({ moderationHiddenAt: new Date() }))).toBe(false);
  });

  it('адрес архивной страницы — /archive/{slug}-{id}', () => {
    expect(archivePath(product())).toBe(`/archive/pled-krupnoy-vyazki-${PRODUCT_ID}`);
  });
});

describe('410 PRODUCT_GONE (SYS-02)', () => {
  it('архивный товар с витрины отдаёт ссылку на архив', () => {
    expect(describeProductGone(product())).toEqual({
      reason: 'ARCHIVED',
      archiveUrl: `/archive/pled-krupnoy-vyazki-${PRODUCT_ID}`,
    });
  });

  it('черновик, скрытый и скрытый модератором — без ссылки на архив', () => {
    expect(describeProductGone(product({ status: 'DRAFT' }))).toEqual({ reason: 'UNAVAILABLE' });
    expect(describeProductGone(product({ status: 'PUBLISHED' }))).toEqual({
      reason: 'UNAVAILABLE',
    });
    expect(describeProductGone(product({ moderationHiddenAt: new Date() }))).toEqual({
      reason: 'UNAVAILABLE',
    });
  });

  it('архивный товар без публикации — без ссылки на архив', () => {
    expect(describeProductGone(product({ publishedAt: null }))).toEqual({ reason: 'UNAVAILABLE' });
  });
});

describe('признак «продано»', () => {
  it('продано, если есть оплаченные экземпляры', () => {
    expect(isProductSold(product({ salesCount: 1 }))).toBe(true);
    expect(isProductSold(product({ salesCount: 0 }))).toBe(false);
  });
});

describe('автоархив единственного экземпляра', () => {
  it('проданный единственный экземпляр архивируется', () => {
    expect(isSoldOutOneOfAKind(product(), [variant({ stockQty: 0 })])).toBe(true);
  });

  it('остаток или резерв другого покупателя — ещё не продан', () => {
    expect(isSoldOutOneOfAKind(product(), [variant({ stockQty: 1 })])).toBe(false);
    expect(isSoldOutOneOfAKind(product(), [variant({ stockQty: 1, reservedQty: 1 })])).toBe(true);
  });

  it('безлимитный остаток не считается проданным', () => {
    expect(isSoldOutOneOfAKind(product(), [variant({ stockQty: null })])).toBe(false);
  });

  it('неактивный вариант не мешает архиву', () => {
    expect(
      isSoldOutOneOfAKind(product(), [
        variant({ stockQty: 0 }),
        variant({ stockQty: 1, isActive: false }),
      ]),
    ).toBe(true);
  });

  it('другие режимы наличия не архивируются автоматически', () => {
    expect(isSoldOutOneOfAKind(product({ availabilityMode: 'IN_STOCK' }), [variant()])).toBe(false);
    expect(isSoldOutOneOfAKind(product({ availabilityMode: 'LIMITED_EDITION' }), [variant()])).toBe(
      false,
    );
  });
});

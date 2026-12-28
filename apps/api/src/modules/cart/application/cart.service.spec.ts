import { describe, expect, it, vi } from 'vitest';
import type { CatalogService, SellableVariant } from '../../catalog/index.js';
import type { RecommendationService } from '../../search/index.js';
import type { Shop, ShopsService } from '../../shops/index.js';
import { CartService } from './cart.service.js';
import type { CartItemRecord, CartRecord } from '../domain/cart.entity.js';
import type { CartRepository } from '../domain/cart.repository.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

function variant(overrides: Partial<SellableVariant> = {}): SellableVariant {
  return {
    variantId: 'v1',
    productId: 'p1',
    shopId: 's1',
    title: 'Серый 130x170',
    attributes: {},
    productTitle: 'Плед крупной вязки',
    productSlug: 'pled',
    coverUrl: 'https://example.com/pled.webp',
    priceMinor: 450_000,
    availableQty: 5,
    isActive: true,
    isProductAvailable: true,
    leadTimeDays: null,
    availabilityMode: 'IN_STOCK',
    productLeadTimeDays: null,
    ...overrides,
  };
}

function shop(overrides: Partial<Shop> = {}): Shop {
  return {
    id: 's1',
    ownerUserId: 'owner-1',
    slug: 'anna',
    name: 'Мастерская Анны',
    description: null,
    city: null,
    logoUrl: null,
    contactPhone: null,
    pickupAddress: null,
    returnPolicy: null,
    story: null,
    specialization: null,
    productionInfo: null,
    productionTerms: null,
    websiteUrl: null,
    coverUrl: null,
    logoMediaId: null,
    coverMediaId: null,
    socialLinks: [],
    status: 'ACTIVE',
    isHidden: false,
    approvedAt: null,
    vacationFrom: null,
    vacationTo: null,
    vacationMode: null,
    vacationMessage: null,
    closeRequestedAt: null,
    closedAt: null,
    shippingPriceMinor: 0,
    pickupAvailable: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function item(overrides: Partial<CartItemRecord> = {}): CartItemRecord {
  return {
    id: 'i1',
    cartId: 'c1',
    productId: 'p1',
    variantId: 'v1',
    shopId: 's1',
    qty: 1,
    titleSnapshot: 'Плед крупной вязки',
    variantTitleSnapshot: 'Серый 130x170',
    priceMinorSnapshot: 450_000,
    coverUrlSnapshot: 'https://example.com/pled.webp',
    isAvailable: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function cart(items: readonly CartItemRecord[]): CartRecord {
  return { id: 'c1', userId: 'u1', currency: 'RUB', items };
}

function build(
  options: {
    readonly cart?: CartRecord | null;
    readonly variants?: readonly SellableVariant[];
    readonly shops?: readonly Shop[];
  } = {},
) {
  const repository = {
    findByUserId: vi.fn(async () => options.cart ?? null),
    addItem: vi.fn(async () => undefined),
    updateQty: vi.fn(async () => true),
    removeItem: vi.fn(async () => true),
    clear: vi.fn(async () => undefined),
    updateAvailability: vi.fn(async () => undefined),
  };
  const catalog = {
    getSellableVariants: vi.fn(async () => [...(options.variants ?? [variant()])]),
  };
  const shops = {
    getShopsByIds: vi.fn(async () => [...(options.shops ?? [shop()])]),
  };
  const recommendations = {
    recordInteraction: vi.fn(async () => undefined),
    replaceCartSignals: vi.fn(async () => undefined),
  };

  return {
    service: new CartService(
      repository as unknown as CartRepository,
      catalog as unknown as CatalogService,
      shops as unknown as ShopsService,
      recommendations as unknown as RecommendationService,
    ),
    repository,
    catalog,
    shops,
    recommendations,
  };
}

describe('CartService', () => {
  it('без корзины отдаёт пустой ответ без записи в БД', async () => {
    const { service, repository } = build();

    await expect(service.getCart('u1')).resolves.toEqual({
      currency: 'RUB',
      items: [],
      itemsTotalMinor: 0,
      hasUnavailable: false,
    });
    expect(repository.updateAvailability).not.toHaveBeenCalled();
  });

  it('добавляет позицию со снимками текущего каталога', async () => {
    const { service, repository, recommendations } = build();

    await service.addItem('u1', 'v1', 2);

    expect(recommendations.recordInteraction).toHaveBeenCalledWith('u1', 'p1', 'CART');
    expect(repository.addItem).toHaveBeenCalledWith('u1', {
      productId: 'p1',
      variantId: 'v1',
      shopId: 's1',
      qty: 2,
      titleSnapshot: 'Плед крупной вязки',
      variantTitleSnapshot: 'Серый 130x170',
      priceMinorSnapshot: 450_000,
      coverUrlSnapshot: 'https://example.com/pled.webp',
    });
  });
it('увеличивает существующую позицию и считает итог по снимкам', async () => {
    const { service, repository } = build({ cart: cart([item({ qty: 2 })]) });

    const result = await service.addItem('u1', 'v1', 1);

    expect(repository.addItem).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({ qty: 1 }),
    );
    expect(result.itemsTotalMinor).toBe(450_000 * 2);
  });

  it('не даёт превысить лимит 10 на вариант', async () => {
    const { service, repository } = build({ cart: cart([item({ qty: 10 })]) });

    await expect(service.addItem('u1', 'v1', 1)).rejects.toMatchObject({
      code: 'INVALID_QTY',
      httpStatus: 422,
    });
    expect(repository.addItem).not.toHaveBeenCalled();
  });

  it('не даёт добавить больше доступного остатка', async () => {
    const { service } = build({ variants: [variant({ availableQty: 2 })] });

    await expect(service.addItem('u1', 'v1', 3)).rejects.toMatchObject({
      code: 'OUT_OF_STOCK',
      httpStatus: 409,
    });
  });

  it('не добавляет скрытый товар, неактивный вариант или скрытую мастерскую', async () => {
    const hiddenProduct = build({
      variants: [variant({ isProductAvailable: false })],
    });
    await expect(hiddenProduct.service.addItem('u1', 'v1', 1)).rejects.toMatchObject({
      code: 'VARIANT_NOT_FOUND',
      httpStatus: 404,
    });

    const inactive = build({ variants: [variant({ isActive: false })] });
    await expect(inactive.service.addItem('u1', 'v1', 1)).rejects.toMatchObject({
      code: 'VARIANT_NOT_FOUND',
    });

    const hiddenShop = build({ shops: [shop({ isHidden: true })] });
    await expect(hiddenShop.service.addItem('u1', 'v1', 1)).rejects.toMatchObject({
      code: 'VARIANT_NOT_FOUND',
    });
  });

  it('помечает позицию недоступной и сохраняет флаг', async () => {
    const { service, repository } = build({
      cart: cart([item({ qty: 2 })]),
      variants: [variant({ availableQty: 1 })],
    });

    const result = await service.getCart('u1');

    expect(result.items[0]).toMatchObject({
      id: 'i1',
      productSlug: 'pled',
      shopSlug: 'anna',
      availableQty: 1,
      isAvailable: false,
    });
    expect(result.hasUnavailable).toBe(true);
    expect(repository.updateAvailability).toHaveBeenCalledWith('u1', [
      { itemId: 'i1', isAvailable: false },
    ]);
  });

  it('не меняет флаг, если доступность не изменилась', async () => {
    const { service, repository } = build({ cart: cart([item()]) });

    await service.getCart('u1');

    expect(repository.updateAvailability).toHaveBeenCalledWith('u1', []);
  });

  it('меняет количество в пределах остатка, а больше остатка — 409', async () => {
    const { service, repository } = build({
      cart: cart([item()]),
      variants: [variant({ availableQty: 3 })],
    });

    await service.updateQty('u1', 'i1', 2);
    expect(repository.updateQty).toHaveBeenCalledWith('u1', 'i1', 2);

    await expect(service.updateQty('u1', 'i1', 4)).rejects.toMatchObject({
      code: 'OUT_OF_STOCK',
      httpStatus: 409,
    });
  });

  it('чужая позиция при изменении и удалении — CART_ITEM_NOT_FOUND', async () => {
    const { service, repository } = build();
    repository.updateQty.mockResolvedValue(false);
    repository.removeItem.mockResolvedValue(false);

    await expect(service.updateQty('u1', 'i1', 2)).rejects.toMatchObject({
      code: 'CART_ITEM_NOT_FOUND',
      httpStatus: 404,
    });
    await expect(service.removeItem('u1', 'i1')).rejects.toMatchObject({
      code: 'CART_ITEM_NOT_FOUND',
    });
  });

  it('отдаёт срок изготовления товара и условия возврата бренда', async () => {
    const { service } = build({
      cart: cart([item()]),
      variants: [variant({ leadTimeDays: null, productLeadTimeDays: 5 })],
      shops: [shop({ returnPolicy: 'Возврат в течение 14 дней.' })],
    });

    const result = await service.getCart('u1');

    expect(result.items[0]).toMatchObject({
      leadTimeDays: 5,
      shopReturnPolicy: 'Возврат в течение 14 дней.',
    });
  });

  it('срок изготовления варианта важнее срока товара', async () => {
    const { service } = build({
      cart: cart([item()]),
      variants: [variant({ leadTimeDays: 2, productLeadTimeDays: 5 })],
    });

    const result = await service.getCart('u1');

    expect(result.items[0]?.leadTimeDays).toBe(2);
  });
});
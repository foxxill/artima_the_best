import { describe, expect, it, vi } from 'vitest';
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import type { CatalogService, SellableVariant } from '../../catalog/index.js';
import type { RecommendationService } from '../../search/index.js';
import type { Shop, ShopsService } from '../../shops/index.js';
import { CartService } from './cart.service.js';
import type { CartItemRecord, CartOwner, CartRecord } from '../domain/cart.entity.js';
import type { CartRepository } from '../domain/cart.repository.js';
import { hashGuestCartToken } from '../domain/guest-cart-token.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');
const USER: CartOwner = { kind: 'user', userId: 'u1' };
const GUEST_TOKEN = 'guest-token-0123456789abcdefghijklmnop';
const GUEST: CartOwner = {
  kind: 'guest',
  tokenHash: hashGuestCartToken(GUEST_TOKEN),
  expiresAt: new Date(Date.now() + 86_400_000),
};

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
    priceMinorAdded: 450_000,
    coverUrlSnapshot: 'https://example.com/pled.webp',
    isAvailable: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function cart(items: readonly CartItemRecord[], owner: CartOwner = USER): CartRecord {
  return { id: 'c1', owner, currency: 'RUB', items };
}

function build(
  options: {
    readonly cart?: CartRecord | null;
    readonly guestCart?: CartRecord | null;
    readonly variants?: readonly SellableVariant[];
    readonly shops?: readonly Shop[];
  } = {},
) {
  const repository = {
    findByOwner: vi.fn(async (owner: CartOwner) =>
      owner.kind === 'guest' ? (options.guestCart ?? null) : (options.cart ?? null),
    ),
    addItem: vi.fn(async () => undefined),
    updateQty: vi.fn(async () => true),
    removeItem: vi.fn(async () => true),
    clear: vi.fn(async () => undefined),
    removeItems: vi.fn(async () => 0),
    updateAvailability: vi.fn(async () => undefined),
    updatePriceSnapshots: vi.fn(async () => undefined),
    confirmPrices: vi.fn(async () => 1),
    mergeGuestIntoUser: vi.fn(async () => 1),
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
      { GUEST_SESSION_TTL_DAYS: 30 } as AppConfig,
    ),
    repository,
    catalog,
    shops,
    recommendations,
  };
}

describe('CartService', () => {
  it('без владельца и без корзины отдаёт пустой ответ без записи в БД', async () => {
    const { service, repository } = build();

    await expect(service.getCart(null)).resolves.toEqual({
      currency: 'RUB',
      items: [],
      groups: [],
      itemsTotalMinor: 0,
      hasUnavailable: false,
      ordersCount: 0,
      ordersWarning: null,
      changes: [],
      requiresPriceConfirmation: false,
    });
    await expect(service.getCart(USER)).resolves.toMatchObject({ items: [] });
    expect(repository.updateAvailability).not.toHaveBeenCalled();
  });

  it('добавляет позицию со снимками текущего каталога и ценой добавления', async () => {
    const { service, repository, recommendations } = build();

    await service.addItem(USER, 'v1', 2);

    expect(recommendations.recordInteraction).toHaveBeenCalledWith('u1', 'p1', 'CART');
    expect(repository.addItem).toHaveBeenCalledWith(USER, {
      productId: 'p1',
      variantId: 'v1',
      shopId: 's1',
      qty: 2,
      titleSnapshot: 'Плед крупной вязки',
      variantTitleSnapshot: 'Серый 130x170',
      priceMinorSnapshot: 450_000,
      priceMinorAdded: 450_000,
      coverUrlSnapshot: 'https://example.com/pled.webp',
    });
  });

  it('гостю не пишет сигналы рекомендаций и работает по своему владельцу', async () => {
    const { service, repository, recommendations } = build();

    await service.addItem(GUEST, 'v1', 1);

    expect(repository.addItem).toHaveBeenCalledWith(GUEST, expect.objectContaining({ qty: 1 }));
    expect(recommendations.recordInteraction).not.toHaveBeenCalled();
    expect(recommendations.replaceCartSignals).not.toHaveBeenCalled();
  });

  it('увеличивает существующую позицию и считает итог по снимкам', async () => {
    const { service, repository } = build({ cart: cart([item({ qty: 2 })]) });

    const result = await service.addItem(USER, 'v1', 1);

    expect(repository.addItem).toHaveBeenCalledWith(
      USER,
      expect.objectContaining({ qty: 1 }),
    );
    expect(result.itemsTotalMinor).toBe(450_000 * 2);
  });

  it('не даёт превысить лимит 10 на вариант', async () => {
    const { service, repository } = build({ cart: cart([item({ qty: 10 })]) });

    await expect(service.addItem(USER, 'v1', 1)).rejects.toMatchObject({
      code: 'INVALID_QTY',
      httpStatus: 422,
    });
    expect(repository.addItem).not.toHaveBeenCalled();
  });

  it('не даёт добавить больше доступного остатка — QTY_EXCEEDS_STOCK', async () => {
    const { service } = build({ variants: [variant({ availableQty: 2 })] });

    await expect(service.addItem(USER, 'v1', 3)).rejects.toMatchObject({
      code: 'QTY_EXCEEDS_STOCK',
      httpStatus: 409,
    });
  });

  it('скрытый товар — PRODUCT_GONE, неактивный вариант — VARIANT_NOT_FOUND, скрытый бренд — SHOP_SUSPENDED', async () => {
    const hiddenProduct = build({ variants: [variant({ isProductAvailable: false })] });
    await expect(hiddenProduct.service.addItem(USER, 'v1', 1)).rejects.toMatchObject({
      code: 'PRODUCT_GONE',
      httpStatus: 410,
    });

    const inactive = build({ variants: [variant({ isActive: false })] });
    await expect(inactive.service.addItem(USER, 'v1', 1)).rejects.toMatchObject({
      code: 'VARIANT_NOT_FOUND',
      httpStatus: 404,
    });

    const hiddenShop = build({ shops: [shop({ isHidden: true })] });
    await expect(hiddenShop.service.addItem(USER, 'v1', 1)).rejects.toMatchObject({
      code: 'SHOP_SUSPENDED',
      httpStatus: 410,
    });
  });

  it('отпуск HIDE_BUY блокирует добавление — SHOP_ON_VACATION', async () => {
    const { service } = build({
      shops: [
        shop({
          vacationFrom: new Date(Date.now() - 86_400_000),
          vacationTo: new Date(Date.now() + 86_400_000),
          vacationMode: 'HIDE_BUY',
        }),
      ],
    });

    await expect(service.addItem(USER, 'v1', 1)).rejects.toMatchObject({
      code: 'SHOP_ON_VACATION',
      httpStatus: 409,
    });
  });

  it('помечает позицию недоступной и сохраняет флаг', async () => {
    const { service, repository } = build({
      cart: cart([item({ qty: 2 })]),
      variants: [variant({ availableQty: 1 })],
    });

    const result = await service.getCart(USER);

    expect(result.items[0]).toMatchObject({
      id: 'i1',
      productSlug: 'pled',
      shopSlug: 'anna',
      availableQty: 1,
      isAvailable: false,
      change: 'UNAVAILABLE',
    });
    expect(result.hasUnavailable).toBe(true);
    expect(repository.updateAvailability).toHaveBeenCalledWith(USER, [
      { itemId: 'i1', isAvailable: false },
    ]);
  });

  it('не меняет флаг, если доступность не изменилась', async () => {
    const { service, repository } = build({ cart: cart([item()]) });

    await service.getCart(USER);

    expect(repository.updateAvailability).toHaveBeenCalledWith(USER, []);
  });

  it('показывает изменение цены: старая цена добавления и новая из каталога', async () => {
    const { service, repository } = build({
      cart: cart([item({ priceMinorAdded: 400_000, priceMinorSnapshot: 400_000 })]),
      variants: [variant({ priceMinor: 450_000 })],
    });

    const result = await service.getCart(USER);

    expect(result.items[0]).toMatchObject({
      priceMinorAdded: 400_000,
      priceMinorSnapshot: 450_000,
      priceMinorCurrent: 450_000,
      priceChanged: true,
      change: 'PRICE_CHANGED',
    });
    expect(result.requiresPriceConfirmation).toBe(true);
    expect(result.changes).toEqual([
      {
        itemId: 'i1',
        variantId: 'v1',
        title: 'Плед крупной вязки',
        kind: 'PRICE_CHANGED',
        priceMinorAdded: 400_000,
        priceMinorCurrent: 450_000,
      },
    ]);
    expect(repository.updatePriceSnapshots).toHaveBeenCalledWith(USER, [
      { itemId: 'i1', priceMinorSnapshot: 450_000 },
    ]);
  });

  it('подтверждение цены снимает требование подтверждения', async () => {
    const { service, repository } = build({
      cart: cart([item({ priceMinorAdded: 450_000, priceMinorSnapshot: 450_000 })]),
    });

    const result = await service.confirmPrices(USER, null);

    expect(repository.confirmPrices).toHaveBeenCalledWith(USER, null);
    expect(result.requiresPriceConfirmation).toBe(false);
  });

  it('группирует по брендам, считает подитоги и предупреждает о разделении заказа', async () => {
    const { service } = build({
      cart: cart([
        item({ id: 'i1', variantId: 'v1', shopId: 's1' }),
        item({ id: 'i2', variantId: 'v2', shopId: 's2', productId: 'p2' }),
      ]),
      variants: [
        variant({ variantId: 'v1', shopId: 's1', priceMinor: 450_000 }),
        variant({ variantId: 'v2', shopId: 's2', productId: 'p2', priceMinor: 200_000 }),
      ],
      shops: [
        shop({ id: 's1', slug: 'anna', name: 'Мастерская Анны', shippingPriceMinor: 50_000 }),
        shop({ id: 's2', slug: 'boris', name: 'Мастерская Бориса', pickupAvailable: false }),
      ],
    });

    const result = await service.getCart(USER);

    expect(result.groups).toHaveLength(2);
    expect(result.groups[0]).toMatchObject({
      shopId: 's1',
      shopSlug: 'anna',
      itemsTotalMinor: 450_000,
      shippingPriceMinor: 50_000,
      isAvailable: true,
      unavailableReason: null,
    });
    expect(result.groups[1]).toMatchObject({ shopId: 's2', pickupAvailable: false });
    expect(result.ordersCount).toBe(2);
    expect(result.ordersWarning).toBe(
      'Заказ будет разделён на 2 заказа от 2 брендов: отдельные отправки, сроки и возвраты.',
    );
  });

  it('один бренд — без предупреждения о разделении', async () => {
    const { service } = build({ cart: cart([item()]) });

    const result = await service.getCart(USER);

    expect(result.ordersCount).toBe(1);
    expect(result.ordersWarning).toBeNull();
  });

  it('отпуск бренда помечает позиции и группу причиной SHOP_ON_VACATION', async () => {
    const { service } = build({
      cart: cart([item()]),
      shops: [
        shop({
          vacationFrom: new Date(Date.now() - 86_400_000),
          vacationTo: new Date(Date.now() + 86_400_000),
          vacationMode: 'HIDE_BUY',
        }),
      ],
    });

    const result = await service.getCart(USER);

    expect(result.items[0]).toMatchObject({ isAvailable: false, change: 'SHOP_ON_VACATION' });
    expect(result.groups[0]).toMatchObject({
      isAvailable: false,
      unavailableReason: 'SHOP_ON_VACATION',
    });
    expect(result.changes.map((change) => change.kind)).toContain('SHOP_ON_VACATION');
  });

  it('скрытый товар в корзине — PRODUCT_GONE и isAvailable: false', async () => {
    const { service } = build({
      cart: cart([item()]),
      variants: [variant({ isProductAvailable: false })],
    });

    const result = await service.getCart(USER);

    expect(result.items[0]).toMatchObject({
      isAvailable: false,
      change: 'PRODUCT_GONE',
      priceMinorCurrent: null,
    });
    expect(result.hasUnavailable).toBe(true);
  });

  it('меняет количество в пределах остатка, а больше остатка — QTY_EXCEEDS_STOCK', async () => {
    const { service, repository } = build({
      cart: cart([item()]),
      variants: [variant({ availableQty: 3 })],
    });

    await service.updateQty(USER, 'i1', 2);
    expect(repository.updateQty).toHaveBeenCalledWith(USER, 'i1', 2);

    await expect(service.updateQty(USER, 'i1', 4)).rejects.toMatchObject({
      code: 'QTY_EXCEEDS_STOCK',
      httpStatus: 409,
    });
  });

  it('изменение количества недоступного товара — CART_ITEM_UNAVAILABLE', async () => {
    const { service } = build({
      cart: cart([item()]),
      variants: [variant({ isProductAvailable: false })],
    });

    await expect(service.updateQty(USER, 'i1', 2)).rejects.toMatchObject({
      code: 'CART_ITEM_UNAVAILABLE',
      httpStatus: 409,
    });
  });

  it('чужая позиция при изменении и удалении — CART_ITEM_NOT_FOUND', async () => {
    const { service, repository } = build();
    repository.updateQty.mockResolvedValue(false);
    repository.removeItem.mockResolvedValue(false);

    await expect(service.updateQty(USER, 'i1', 2)).rejects.toMatchObject({
      code: 'CART_ITEM_NOT_FOUND',
      httpStatus: 404,
    });
    await expect(service.removeItem(USER, 'i1')).rejects.toMatchObject({
      code: 'CART_ITEM_NOT_FOUND',
    });
    await expect(service.updateQty(null, 'i1', 2)).rejects.toMatchObject({
      code: 'CART_ITEM_NOT_FOUND',
    });
  });

  it('отдаёт срок изготовления товара и условия возврата бренда', async () => {
    const { service } = build({
      cart: cart([item()]),
      variants: [variant({ leadTimeDays: null, productLeadTimeDays: 5 })],
      shops: [shop({ returnPolicy: 'Возврат в течение 14 дней.' })],
    });

    const result = await service.getCart(USER);

    expect(result.items[0]).toMatchObject({
      leadTimeDays: 5,
      shopReturnPolicy: 'Возврат в течение 14 дней.',
    });
    expect(result.groups[0]?.leadTimeDays).toBe(5);
  });

  it('срок изготовления варианта важнее срока товара', async () => {
    const { service } = build({
      cart: cart([item()]),
      variants: [variant({ leadTimeDays: 2, productLeadTimeDays: 5 })],
    });

    const result = await service.getCart(USER);

    expect(result.items[0]?.leadTimeDays).toBe(2);
  });

  it('сливает гостевую корзину в пользовательскую в пределах остатка', async () => {
    const guestCart = cart(
      [
        item({ id: 'g1', cartId: 'gc1', variantId: 'v1', qty: 3, priceMinorAdded: 400_000 }),
        item({ id: 'g2', cartId: 'gc1', variantId: 'v2', productId: 'p2', qty: 2 }),
      ],
      GUEST,
    );
    const { service, repository, recommendations } = build({
      guestCart,
      variants: [
        variant({ variantId: 'v1', availableQty: 4, priceMinor: 450_000 }),
        variant({ variantId: 'v2', productId: 'p2', isProductAvailable: false }),
      ],
    });

    await service.mergeGuestCart('u1', GUEST_TOKEN);

    expect(repository.mergeGuestIntoUser).toHaveBeenCalledWith(
      'u1',
      hashGuestCartToken(GUEST_TOKEN),
      [
        {
          item: expect.objectContaining({
            variantId: 'v1',
            qty: 3,
            priceMinorSnapshot: 450_000,
            priceMinorAdded: 400_000,
          }),
          maxQty: 4,
        },
      ],
    );
    expect(recommendations.recordInteraction).toHaveBeenCalledWith('u1', 'p1', 'CART');
  });

  it('без гостевого токена слияние не трогает корзину', async () => {
    const { service, repository } = build();

    await service.mergeGuestCart('u1', null);

    expect(repository.mergeGuestIntoUser).not.toHaveBeenCalled();
  });

  it('слияние ограничивает единственный экземпляр одной штукой', async () => {
    const guestCart = cart(
      [item({ id: 'g1', cartId: 'gc1', variantId: 'v1', qty: 2 })],
      GUEST,
    );
    const { service, repository } = build({
      guestCart,
      variants: [variant({ variantId: 'v1', availabilityMode: 'ONE_OF_A_KIND', availableQty: 5 })],
    });

    await service.mergeGuestCart('u1', GUEST_TOKEN);

    expect(repository.mergeGuestIntoUser).toHaveBeenCalledWith(
      'u1',
      hashGuestCartToken(GUEST_TOKEN),
      [expect.objectContaining({ maxQty: 1 })],
    );
  });
});

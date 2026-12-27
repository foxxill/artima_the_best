import { describe, expect, it, vi } from 'vitest';
import type { Shop, ShopsService } from '../../shops/index.js';
import type { ProductModerationEvent, ProductWithVariants } from '../domain/product.entity.js';
import type { ProductRepository } from '../domain/product.repository.js';
import type { CatalogService } from './catalog.service.js';
import { ProductModerationService } from './product-moderation.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

function shop(id: string, overrides: Partial<Shop> = {}): Shop {
  return {
    id,
    ownerUserId: `owner-${id}`,
    slug: `${id}-slug`,
    name: `${id}-name`,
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
    shippingPriceMinor: 0,
    pickupAvailable: true,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function product(overrides: Partial<ProductWithVariants> = {}): ProductWithVariants {
  return {
    id: 'p1',
    shopId: 'shop-1',
    categoryId: 'cat-1',
    slug: 'pled',
    title: 'Плед зимний',
    description: 'Тёплый плед для теста',
    materials: [],
    tags: [],
    imageUrls: [],
    imageCardUrls: [],
    imageThumbUrls: [],
    imageMediaIds: [],
    status: 'PUBLISHED',
    isHidden: false,
    moderationHiddenAt: null,
    moderationNote: null,
    publishedAt: NOW,
    priceFromMinor: 100_000,
    leadTimeDays: null,
    availabilityMode: 'IN_STOCK',
    productionDaysMin: null,
    productionDaysMax: null,
    preorderShipDate: null,
    editionSize: null,
    editionNumber: null,
    scheduledPublishAt: null,
    salesCount: 0,
    createdAt: NOW,
    updatedAt: NOW,
    variants: [],
    ...overrides,
  };
}

function event(action: ProductModerationEvent['action']): ProductModerationEvent {
  return {
    id: `e-${action}`,
    productId: 'p1',
    action,
    internalReason: 'причина',
    publicMessage: 'сообщение',
    actorUserId: 'admin-1',
    createdAt: NOW,
  };
}

interface Stubs {
  products?: Partial<ProductRepository>;
  shops?: Partial<ShopsService>;
  catalog?: Partial<CatalogService>;
}

function build(stubs: Stubs = {}) {
  const products = {
    findByIds: vi.fn(async (ids: readonly string[]) => ids.map((id) => product({ id }))),
    listByShopIds: vi.fn(async () => [product()]),
    setModerationHidden: vi.fn(async (productId: string, hidden: boolean) =>
      product({
        id: productId,
        moderationHiddenAt: hidden ? NOW : null,
        moderationNote: hidden ? 'Скрыто до проверки' : null,
      }),
    ),
    listModerationEvents: vi.fn(async () => []),
    ...stubs.products,
  };
  const shops = {
    getShopsByIds: vi.fn(async (ids: readonly string[]) => ids.map((id) => shop(id))),
    listAllShopIds: vi.fn(async () => ['shop-1']),
    ...stubs.shops,
  };
  const catalog = { refreshSearch: vi.fn(async () => undefined), ...stubs.catalog };

  const service = new ProductModerationService(
    products as unknown as ProductRepository,
    shops as unknown as ShopsService,
    catalog as unknown as CatalogService,
  );

  return { service, products, shops, catalog };
}

describe('ProductModerationService: решения', () => {
  it('скрытие пишет сообщение в note, событие видно в карточке, поиск обновляется', async () => {
    const { service, products, catalog } = build({
      products: {
        findByIds: vi.fn(async (ids: readonly string[]) =>
          ids.map((id) =>
            product({
              id,
              moderationHiddenAt: NOW,
              moderationNote: 'Скрыто до проверки фотографий',
            }),
          ),
        ),
        listModerationEvents: vi.fn(async () => [event('HIDE')]),
      },
    });

    const review = await service.hide('admin-1', 'p1', {
      internalReason: 'фото не соответствуют',
      publicMessage: 'Скрыто до проверки фотографий',
    });

    expect(products.setModerationHidden).toHaveBeenCalledWith('p1', true, {
      note: 'Скрыто до проверки фотографий',
      actorUserId: 'admin-1',
      internalReason: 'фото не соответствуют',
      publicMessage: 'Скрыто до проверки фотографий',
    });
    expect(catalog.refreshSearch).toHaveBeenCalledWith(['p1']);
    expect(review.product.moderationHiddenAt).toEqual(NOW);
    expect(review.events).toHaveLength(1);
    expect(review.shop).toEqual({ id: 'shop-1', slug: 'shop-1-slug', name: 'shop-1-name' });
  });

  it('возврат очищает метку и не требует публичного сообщения', async () => {
    const { service, products } = build();

    await service.restore('admin-1', 'p1', { internalReason: 'проверено вручную' });

    expect(products.setModerationHidden).toHaveBeenCalledWith('p1', false, {
      note: null,
      actorUserId: 'admin-1',
      internalReason: 'проверено вручную',
      publicMessage: null,
    });
  });

  it('без причины или без сообщения при скрытии — 422, репозиторий не вызывается', async () => {
    const { service, products } = build();

    await expect(service.hide('admin-1', 'p1', {})).rejects.toMatchObject({
      code: 'MODERATION_REASON_REQUIRED',
      httpStatus: 422,
    });
    await expect(
      service.hide('admin-1', 'p1', { internalReason: 'фото не соответствуют' }),
    ).rejects.toMatchObject({ code: 'MODERATION_MESSAGE_REQUIRED', httpStatus: 422 });
    await expect(service.restore('admin-1', 'p1', {})).rejects.toMatchObject({
      code: 'MODERATION_REASON_REQUIRED',
    });
    expect(products.setModerationHidden).not.toHaveBeenCalled();
  });

  it('свой бренд модерировать нельзя — 403 OWN_SHOP_MODERATION', async () => {
    const { service, products } = build({
      shops: {
        getShopsByIds: vi.fn(async (ids: readonly string[]) =>
          ids.map((id) => shop(id, { ownerUserId: 'admin-1' })),
        ),
      },
    });

    await expect(
      service.hide('admin-1', 'p1', { internalReason: 'причина', publicMessage: 'сообщение' }),
    ).rejects.toMatchObject({ code: 'OWN_SHOP_MODERATION', httpStatus: 403 });
    await expect(service.getForReview('admin-1', 'p1')).rejects.toMatchObject({
      code: 'OWN_SHOP_MODERATION',
    });
    expect(products.setModerationHidden).not.toHaveBeenCalled();
  });

  it('неизвестный товар — 404 PRODUCT_NOT_FOUND', async () => {
    const { service } = build({ products: { findByIds: vi.fn(async () => []) } });

    await expect(service.getForReview('admin-1', 'missing')).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      httpStatus: 404,
    });
  });
});

describe('ProductModerationService.list', () => {
  it('фильтрует по поиску и признаку скрытия и добавляет бренд', async () => {
    const { service, shops } = build({
      products: {
        listByShopIds: vi.fn(async () => [
          product({ id: 'p1', title: 'Плед зимний' }),
          product({ id: 'p2', title: 'Свеча', moderationHiddenAt: NOW }),
        ]),
      },
    });

    const all = await service.list({});
    expect(all.map((item) => item.product.id)).toEqual(['p1', 'p2']);
    expect(all[0]?.shop).toEqual({ id: 'shop-1', slug: 'shop-1-slug', name: 'shop-1-name' });
    expect(shops.listAllShopIds).toHaveBeenCalled();

    const needle = await service.list({ q: 'плед' });
    expect(needle.map((item) => item.product.id)).toEqual(['p1']);

    const hidden = await service.list({ hidden: 'true' });
    expect(hidden.map((item) => item.product.id)).toEqual(['p2']);

    const visible = await service.list({ hidden: 'false' });
    expect(visible.map((item) => item.product.id)).toEqual(['p1']);
  });

  it('сужает список до одного бренда и не спрашивает все бренды', async () => {
    const { service, products, shops } = build();

    await service.list({ shopId: 'shop-7' });

    expect(products.listByShopIds).toHaveBeenCalledWith(['shop-7']);
    expect(shops.listAllShopIds).not.toHaveBeenCalled();
  });

  it('неизвестный бренд — 404 SHOP_NOT_FOUND', async () => {
    const { service } = build({ shops: { getShopsByIds: vi.fn(async () => []) } });

    await expect(service.list({ shopId: 'nope' })).rejects.toMatchObject({
      code: 'SHOP_NOT_FOUND',
      httpStatus: 404,
    });
  });
});

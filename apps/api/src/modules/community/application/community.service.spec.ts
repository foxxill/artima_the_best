import { describe, expect, it, vi } from 'vitest';
import type { CatalogService, ProductListItem } from '../../catalog/index.js';
import type { Shop, ShopsService } from '../../shops/index.js';
import type { CommunityRepository } from '../domain/community.repository.js';
import { CommunityService, FOLLOWS_FEED_LIMIT } from './community.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

function shop(id: string, overrides: Partial<Shop> = {}): Shop {
  return {
    id,
    ownerUserId: `owner-${id}`,
    slug: `brand-${id}`,
    name: `Бренд ${id}`,
    description: null,
    story: null,
    specialization: null,
    productionInfo: null,
    productionTerms: null,
    websiteUrl: null,
    coverUrl: null,
    logoMediaId: null,
    coverMediaId: null,
    socialLinks: [],
    city: null,
    logoUrl: null,
    contactPhone: null,
    pickupAddress: null,
    returnPolicy: null,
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

function listItem(id: string, shopId = 'shop-1'): ProductListItem {
  return {
    id,
    shopId,
    shopSlug: `brand-${shopId}`,
    shopName: `Бренд ${shopId}`,
    slug: `product-${id}`,
    title: `Товар ${id}`,
    priceFromMinor: 100_000,
    imageUrls: [],
    imageThumbUrls: [],
    publishedAt: NOW,
    leadTimeDays: null,
    availabilityMode: 'IN_STOCK',
    productionDaysMin: null,
    productionDaysMax: null,
    tags: [],
    category: { slug: 'limit', name: 'Лимит' },
    editorialLabel: null,
  };
}

interface Stubs {
  community?: Partial<CommunityRepository>;
  catalog?: Partial<CatalogService>;
  shops?: Partial<ShopsService>;
}

function build(stubs: Stubs = {}) {
  const community = {
    listFavoriteProductIds: vi.fn(async () => ['p1', 'p2']),
    addFavorite: vi.fn(async () => undefined),
    removeFavorite: vi.fn(async () => undefined),
    listFollowedShopIds: vi.fn(async () => ['shop-2', 'shop-1']),
    listFollows: vi.fn(async () => [
      { shopId: 'shop-2', followedAt: NOW },
      { shopId: 'shop-1', followedAt: NOW },
    ]),
    addFollow: vi.fn(async () => undefined),
    removeFollow: vi.fn(async () => undefined),
    ...stubs.community,
  };
  const catalog = {
    getListItemsByIds: vi.fn(async (ids: readonly string[]) => ids.map((id) => listItem(id))),
    listNewestByShops: vi.fn(async (shopIds: readonly string[]) =>
      shopIds.flatMap((shopId) => [listItem(`p-${shopId}`, shopId)]),
    ),
    ...stubs.catalog,
  };
  const shops = {
    getShopsByIds: vi.fn(async (ids: readonly string[]) => ids.map((id) => shop(id))),
    ...stubs.shops,
  };

  const service = new CommunityService(
    community as unknown as CommunityRepository,
    catalog as unknown as CatalogService,
    shops as unknown as ShopsService,
  );
  return { service, community, catalog, shops };
}

describe('CommunityService.listFavorites', () => {
  it('отдаёт видимые избранные товары в порядке добавления', async () => {
    const { service, catalog } = build();

    const items = await service.listFavorites('user-1');

    expect(items.map((item) => item.id)).toEqual(['p1', 'p2']);
    expect(catalog.getListItemsByIds).toHaveBeenCalledWith(['p1', 'p2']);
  });

  it('пустое избранное не ходит в catalog', async () => {
    const { service, catalog } = build({
      community: { listFavoriteProductIds: vi.fn(async () => []) },
    });

    expect(await service.listFavorites('user-1')).toEqual([]);
    expect(catalog.getListItemsByIds).not.toHaveBeenCalled();
  });
});

describe('CommunityService.addFavorite', () => {
  it('добавляет видимый товар', async () => {
    const { service, community, catalog } = build();

    await service.addFavorite('user-1', 'p1');

    expect(catalog.getListItemsByIds).toHaveBeenCalledWith(['p1']);
    expect(community.addFavorite).toHaveBeenCalledWith('user-1', 'p1');
  });

  it('скрытый или несуществующий товар — 404 и запись не создаётся', async () => {
    const { service, community } = build({
      catalog: { getListItemsByIds: vi.fn(async () => []) },
    });

    await expect(service.addFavorite('user-1', 'p-hidden')).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      httpStatus: 404,
    });
    expect(community.addFavorite).not.toHaveBeenCalled();
  });
});

describe('CommunityService.removeFavorite', () => {
  it('удаляет запись текущего пользователя', async () => {
    const { service, community } = build();

    await service.removeFavorite('user-1', 'p1');

    expect(community.removeFavorite).toHaveBeenCalledWith('user-1', 'p1');
  });
});

describe('CommunityService.getFollows', () => {
  it('возвращает видимые бренды в порядке подписки и их новинки', async () => {
    const { service, catalog } = build();

    const feed = await service.getFollows('user-1');

    expect(feed.shops.map((item) => item.id)).toEqual(['shop-2', 'shop-1']);
    expect(catalog.listNewestByShops).toHaveBeenCalledWith(
      ['shop-2', 'shop-1'],
      FOLLOWS_FEED_LIMIT,
    );
    expect(feed.newProducts.map((item) => item.id)).toEqual(['p-shop-2', 'p-shop-1']);
  });

  it('скрытые и приостановленные бренды выпадают из списка и ленты', async () => {
    const { service, catalog } = build({
      community: {
        listFollowedShopIds: vi.fn(async () => ['shop-1', 'shop-2', 'shop-3']),
      },
      shops: {
        getShopsByIds: vi.fn(async () => [
          shop('shop-1', { isHidden: true }),
          shop('shop-2', { status: 'SUSPENDED' }),
          shop('shop-3'),
        ]),
      },
    });

    const feed = await service.getFollows('user-1');

    expect(feed.shops.map((item) => item.id)).toEqual(['shop-3']);
    expect(catalog.listNewestByShops).toHaveBeenCalledWith(['shop-3'], FOLLOWS_FEED_LIMIT);
  });

  it('без подписок и без видимых брендов не ходит в SQL', async () => {
    const empty = build({ community: { listFollowedShopIds: vi.fn(async () => []) } });
    expect(await empty.service.getFollows('user-1')).toEqual({ shops: [], newProducts: [] });
    expect(empty.shops.getShopsByIds).not.toHaveBeenCalled();
    expect(empty.catalog.listNewestByShops).not.toHaveBeenCalled();

    const hidden = build({
      shops: { getShopsByIds: vi.fn(async () => [shop('shop-1', { isHidden: true })]) },
    });
    expect(await hidden.service.getFollows('user-1')).toEqual({ shops: [], newProducts: [] });
    expect(hidden.catalog.listNewestByShops).not.toHaveBeenCalled();
  });
});

describe('CommunityService.addFollow', () => {
  it('подписывает на активный видимый бренд', async () => {
    const { service, community } = build();

    await service.addFollow('user-1', 'shop-1');

    expect(community.addFollow).toHaveBeenCalledWith('user-1', 'shop-1');
  });

  it('скрытый, приостановленный или несуществующий бренд — 404', async () => {
    const hiddenBuild = build({
      shops: { getShopsByIds: vi.fn(async () => [shop('shop-1', { isHidden: true })]) },
    });
    await expect(hiddenBuild.service.addFollow('user-1', 'shop-1')).rejects.toMatchObject({
      code: 'SHOP_NOT_FOUND',
      httpStatus: 404,
    });
    expect(hiddenBuild.community.addFollow).not.toHaveBeenCalled();

    const missingBuild = build({ shops: { getShopsByIds: vi.fn(async () => []) } });
    await expect(missingBuild.service.addFollow('user-1', 'shop-x')).rejects.toMatchObject({
      code: 'SHOP_NOT_FOUND',
      httpStatus: 404,
    });
    expect(missingBuild.community.addFollow).not.toHaveBeenCalled();
  });
});

describe('CommunityService.removeFollow', () => {
  it('отписывает текущего пользователя от бренда', async () => {
    const { service, community } = build();

    await service.removeFollow('user-1', 'shop-1');

    expect(community.removeFollow).toHaveBeenCalledWith('user-1', 'shop-1');
  });
});

describe('CommunityService.listFollowedShops', () => {
  it('отдаёт подписки с датой и отбрасывает скрытые бренды', async () => {
    const followedAt = new Date('2026-01-01T00:00:00.000Z');
    const { service, community } = build({
      community: {
        listFollows: vi.fn(async () => [
          { shopId: 'shop-1', followedAt },
          { shopId: 'shop-hidden', followedAt },
        ]),
      },
      shops: {
        getShopsByIds: vi.fn(async (ids: readonly string[]) =>
          ids.map((id) => (id === 'shop-hidden' ? shop(id, { isHidden: true }) : shop(id))),
        ),
      },
    });

    const follows = await service.listFollowedShops('user-1');

    expect(community.listFollows).toHaveBeenCalledWith('user-1');
    expect(follows).toEqual([{ shopId: 'shop-1', followedAt }]);
  });

  it('без подписок не ходит за брендами', async () => {
    const { service, shops } = build({ community: { listFollows: vi.fn(async () => []) } });

    expect(await service.listFollowedShops('user-1')).toEqual([]);
    expect(shops.getShopsByIds).not.toHaveBeenCalled();
  });
});


import { describe, expect, it, vi } from 'vitest';
import { isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import type {
  CatalogService,
  CategoryNode,
  ListingPage,
  ProductListItem,
} from '../../catalog/index.js';
import type {
  BrandDirectoryItem,
  BrandDirectoryService,
  Shop,
  ShopsService,
} from '../../shops/index.js';
import type { CollectionSummary, CollectionWithItems } from '../domain/collection.entity.js';
import type { CollectionRepository } from '../domain/collection.repository.js';
import type {
  CreateStorefrontSlotData,
  StorefrontSlot,
  StorefrontSlotInput,
} from '../domain/storefront.entity.js';
import type { StorefrontRepository } from '../domain/storefront.repository.js';
import type { EditorialService } from './editorial.service.js';
import { StorefrontService } from './storefront.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function slot(overrides: Partial<StorefrontSlot> = {}): StorefrontSlot {
  return {
    id: 'slot-1',
    place: 'HOME',
    categorySlug: null,
    position: 0,
    source: 'EDITORIAL',
    targetType: 'PRODUCT',
    targetId: 'p1',
    title: null,
    startsAt: null,
    endsAt: null,
    createdByUserId: 'editor-1',
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function input(overrides: Partial<StorefrontSlotInput> = {}): StorefrontSlotInput {
  return {
    source: 'EDITORIAL',
    targetType: 'PRODUCT',
    targetId: 'p1',
    title: null,
    startsAt: null,
    endsAt: null,
    ...overrides,
  };
}

function listItem(id: string): ProductListItem {
  return {
    id,
    shopId: 'shop-1',
    shopSlug: 'shop-1-slug',
    shopName: 'Бренд',
    slug: `product-${id}`,
    title: `Товар ${id}`,
    priceFromMinor: 100_000,
    imageUrls: [`https://example.com/${id}.webp`],
    imageThumbUrls: [],
    publishedAt: NOW,
    leadTimeDays: null,
    availabilityMode: 'IN_STOCK',
    productionDaysMin: null,
    productionDaysMax: null,
    tags: [],
    category: { slug: 'dom', name: 'Дом' },
    editorialLabel: null,
  };
}

function shop(overrides: Partial<Shop> = {}): Shop {
  return {
    id: 'shop-1',
    ownerUserId: 'owner-1',
    slug: 'brand',
    name: 'Бренд',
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
    approvedAt: NOW,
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

function collection(overrides: Partial<CollectionWithItems> = {}): CollectionWithItems {
  return {
    id: 'col-1',
    slug: 'limit',
    title: 'Лимит',
    description: 'Лимитированные серии',
    status: 'PUBLISHED',
    isSponsored: false,
    position: 0,
    publishedAt: NOW,
    curatorName: null,
    createdByUserId: 'editor-1',
    createdAt: NOW,
    updatedAt: NOW,
    items: [{ productId: 'p1', position: 0 }],
    ...overrides,
  };
}

function summary(overrides: Partial<CollectionSummary> = {}): CollectionSummary {
  return {
    slug: 'limit',
    title: 'Лимит',
    description: 'Лимитированные серии',
    isSponsored: false,
    position: 0,
    publishedAt: NOW,
    curatorName: null,
    coverUrl: null,
    itemCount: 1,
    ...overrides,
  };
}

function categoryNode(slug: string, name: string, children: CategoryNode[] = []): CategoryNode {
  return {
    id: `cat-${slug}`,
    parentId: null,
    slug,
    name,
    path: `/${slug}/`,
    depth: 0,
    position: 0,
    isActive: true,
    seoTitle: null,
    seoDescription: null,
    heroText: null,
    children,
  };
}

function brandItem(): BrandDirectoryItem {
  return {
    shop: shop(),
    verified: true,
    categories: [],
    showcase: [],
    isNew: true,
    approvedAt: NOW,
  };
}

const EMPTY_PAGE: ListingPage = {
  items: [],
  nextCursor: null,
  total: 0,
  facets: {
    categories: [],
    brands: [],
    cities: [],
    availability: [],
    leadDays: [],
    attributes: [],
  },
};

interface Stubs {
  storefronts?: Partial<StorefrontRepository>;
  collections?: Partial<CollectionRepository>;
  editorial?: Partial<EditorialService>;
  catalog?: Partial<CatalogService>;
  shops?: Partial<ShopsService>;
  brands?: Partial<BrandDirectoryService>;
}

function build(stubs: Stubs = {}) {
  const replacePlace = vi.fn(
    async (_place: string, _slug: string | null, slots: readonly CreateStorefrontSlotData[]) =>
      slots.map((data, index) => slot({ ...data, id: `slot-${String(index)}` })),
  );
  const storefronts = {
    listByPlace: vi.fn(async () => [slot()]),
    replacePlace,
    ...stubs.storefronts,
  };
  const collections = {
    findById: vi.fn(async () => collection()),
    ...stubs.collections,
  };
  const editorial = {
    listPublished: vi.fn(async () => [summary()]),
    ...stubs.editorial,
  };
  const catalog = {
    getListItemsByIds: vi.fn(async (ids: readonly string[]) => ids.map(listItem)),
    listCategories: vi.fn(async () => [categoryNode('dom', 'Дом')]),
    listNewProducts: vi.fn(async () => ({ ...EMPTY_PAGE, items: [listItem('p1')], total: 1 })),
    ...stubs.catalog,
  };
  const shops = {
    getShopsByIds: vi.fn(async (ids: readonly string[]) => ids.map((id) => shop({ id }))),
    ...stubs.shops,
  };
  const brands = {
    listNewBrands: vi.fn(async () => [brandItem()]),
    ...stubs.brands,
  };

  const service = new StorefrontService(
    storefronts as unknown as StorefrontRepository,
    collections as unknown as CollectionRepository,
    editorial as unknown as EditorialService,
    catalog as unknown as CatalogService,
    shops as unknown as ShopsService,
    brands as unknown as BrandDirectoryService,
  );
  return { service, storefronts, replacePlace, collections, editorial, catalog, shops, brands };
}

describe('StorefrontService.getHome (PUB-01)', () => {
  it('отдаёт активные слоты по порядку с разрешёнными объектами', async () => {
    const { service } = build({
      storefronts: {
        listByPlace: vi.fn(async () => [
          slot({ id: 's1', position: 0, targetType: 'PRODUCT', targetId: 'p1' }),
          slot({ id: 's2', position: 1, targetType: 'BRAND', targetId: 'shop-1' }),
          slot({ id: 's3', position: 2, targetType: 'COLLECTION', targetId: 'col-1' }),
          slot({ id: 's4', position: 3, targetType: 'CATEGORY', targetId: 'dom' }),
        ]),
      },
    });

    const home = await service.getHome(NOW);

    expect(home.slots.map((item) => item.id)).toEqual(['s1', 's2', 's3', 's4']);
    expect(home.slots.map((item) => item.target.type)).toEqual([
      'PRODUCT',
      'BRAND',
      'COLLECTION',
      'CATEGORY',
    ]);
    expect(home.slots[0]?.target).toMatchObject({ type: 'PRODUCT', product: { id: 'p1' } });
    expect(home.slots[1]?.target).toMatchObject({ type: 'BRAND', brand: { id: 'shop-1' } });
    expect(home.slots[2]?.target).toMatchObject({
      type: 'COLLECTION',
      collection: { slug: 'limit', coverUrl: 'https://example.com/p1.webp' },
    });
    expect(home.slots[3]?.target).toMatchObject({
      type: 'CATEGORY',
      category: { slug: 'dom', name: 'Дом' },
    });
    expect(home.fallback).toEqual({ newProducts: [], newBrands: [], collections: [] });
  });

  it('скрытый товар выпадает из слота, остальные блоки остаются', async () => {
    const { service } = build({
      storefronts: {
        listByPlace: vi.fn(async () => [
          slot({ id: 's1', position: 0, targetType: 'PRODUCT', targetId: 'hidden' }),
          slot({ id: 's2', position: 1, targetType: 'PRODUCT', targetId: 'p2' }),
        ]),
      },
      catalog: {
        getListItemsByIds: vi.fn(async (ids: readonly string[]) =>
          ids.filter((id) => id !== 'hidden').map(listItem),
        ),
      },
    });

    const home = await service.getHome(NOW);

    expect(home.slots.map((item) => item.id)).toEqual(['s2']);
    expect(home.slots[0]?.target).toMatchObject({ type: 'PRODUCT', product: { id: 'p2' } });
  });

  it('скрытый бренд и черновик подборки в слот не попадают', async () => {
    const { service } = build({
      storefronts: {
        listByPlace: vi.fn(async () => [
          slot({ id: 's1', targetType: 'BRAND', targetId: 'hidden-shop' }),
          slot({ id: 's2', targetType: 'COLLECTION', targetId: 'draft-col' }),
        ]),
      },
      shops: {
        getShopsByIds: vi.fn(async () => [shop({ id: 'hidden-shop', isHidden: true })]),
      },
      collections: {
        findById: vi.fn(async () => collection({ id: 'draft-col', status: 'DRAFT' })),
      },
    });

    const home = await service.getHome(NOW);

    expect(home.slots).toEqual([]);
    expect(home.fallback.newProducts).toHaveLength(1);
  });

  it('слот вне периода не показывается; если активных нет — включается фолбэк', async () => {
    const { service } = build({
      storefronts: {
        listByPlace: vi.fn(async () => [
          slot({ id: 'future', startsAt: new Date(NOW.getTime() + DAY) }),
          slot({ id: 'past', endsAt: new Date(NOW.getTime() - DAY) }),
        ]),
      },
    });

    const home = await service.getHome(NOW);

    expect(home.slots).toEqual([]);
    expect(home.fallback.newProducts).toHaveLength(1);
    expect(home.fallback.newBrands).toHaveLength(1);
    expect(home.fallback.collections).toHaveLength(1);
  });

  it('без слотов отдаёт фолбэк: новинки, новые бренды, подборки', async () => {
    const { service } = build({ storefronts: { listByPlace: vi.fn(async () => []) } });

    const home = await service.getHome(NOW);

    expect(home.slots).toEqual([]);
    expect(home.fallback.newProducts.map((item) => item.id)).toEqual(['p1']);
    expect(home.fallback.newBrands).toHaveLength(1);
    expect(home.fallback.collections.map((item) => item.slug)).toEqual(['limit']);
  });
});

describe('StorefrontService.replace (ADM-27)', () => {
  it('источник PROMO отклоняется — 422 SLOT_SOURCE_INVALID, запись не идёт', async () => {
    const { service, storefronts } = build();

    try {
      await service.replace('HOME', null, [input({ source: 'PROMO' })], 'editor-1', NOW);
      expect.unreachable('должна быть ошибка');
    } catch (error) {
      expect(isDomainError(error) && error.code).toBe('SLOT_SOURCE_INVALID');
      expect(isDomainError(error) && error.httpStatus).toBe(422);
    }
    expect(storefronts.replacePlace).not.toHaveBeenCalled();
  });

  it('недоступный товар — 422 SLOT_TARGET_UNAVAILABLE', async () => {
    const { service, storefronts } = build({
      catalog: { getListItemsByIds: vi.fn(async () => []) },
    });

    try {
      await service.replace('HOME', null, [input({ targetId: 'hidden' })], 'editor-1', NOW);
      expect.unreachable('должна быть ошибка');
    } catch (error) {
      expect(isDomainError(error) && error.code).toBe('SLOT_TARGET_UNAVAILABLE');
      expect(isDomainError(error) && error.httpStatus).toBe(422);
    }
    expect(storefronts.replacePlace).not.toHaveBeenCalled();
  });

  it('сохраняет позиции по индексу и возвращает админ-вид с названиями', async () => {
    const { service, replacePlace } = build();

    const view = await service.replace(
      'HOME',
      null,
      [
        input({ targetType: 'PRODUCT', targetId: 'p1', title: 'Выбор недели' }),
        input({ targetType: 'CATEGORY', targetId: 'dom' }),
      ],
      'editor-1',
      NOW,
    );

    const saved = replacePlace.mock.calls[0]?.[2] as CreateStorefrontSlotData[];
    expect(saved.map((item) => item.position)).toEqual([0, 1]);
    expect(saved.every((item) => item.createdByUserId === 'editor-1')).toBe(true);
    expect(view.place).toBe('HOME');
    expect(view.categorySlug).toBeNull();
    expect(view.slots).toHaveLength(2);
    expect(view.slots[0]).toMatchObject({
      position: 0,
      targetType: 'PRODUCT',
      targetTitle: 'Товар p1',
      title: 'Выбор недели',
      isActive: true,
    });
    expect(view.slots[1]).toMatchObject({
      position: 1,
      targetType: 'CATEGORY',
      targetTitle: 'Дом',
      isActive: true,
    });
  });

  it('место «категория» без слага — 422, неизвестный раздел — 404', async () => {
    const { service } = build();

    try {
      await service.replace('CATEGORY', null, [], 'editor-1', NOW);
      expect.unreachable('должна быть ошибка');
    } catch (error) {
      expect(isDomainError(error) && error.code).toBe('VALIDATION_ERROR');
    }

    try {
      await service.replace('CATEGORY', 'net-takoy', [], 'editor-1', NOW);
      expect.unreachable('должна быть ошибка');
    } catch (error) {
      expect(isDomainError(error) && error.code).toBe('CATEGORY_NOT_FOUND');
      expect(isDomainError(error) && error.httpStatus).toBe(404);
    }
  });

  it('слоты категории сохраняются со слагом раздела', async () => {
    const { service, replacePlace } = build();

    const view = await service.replace(
      'CATEGORY',
      'dom',
      [input({ targetType: 'CATEGORY', targetId: 'dom' })],
      'editor-1',
      NOW,
    );

    const saved = replacePlace.mock.calls[0]?.[2] as CreateStorefrontSlotData[];
    expect(saved[0]?.place).toBe('CATEGORY');
    expect(saved[0]?.categorySlug).toBe('dom');
    expect(view.categorySlug).toBe('dom');
  });
});

describe('StorefrontService.getAdmin', () => {
  it('помечает неактивные слоты: истёкший период и недоступный объект', async () => {
    const { service } = build({
      storefronts: {
        listByPlace: vi.fn(async () => [
          slot({ id: 'expired', endsAt: new Date(NOW.getTime() - DAY) }),
          slot({ id: 'hidden', targetId: 'hidden' }),
        ]),
      },
      catalog: {
        getListItemsByIds: vi.fn(async (ids: readonly string[]) =>
          ids.filter((id) => id !== 'hidden').map(listItem),
        ),
      },
    });

    const view = await service.getAdmin('HOME', null, NOW);

    expect(view.slots.map((item) => item.isActive)).toEqual([false, false]);
    expect(view.slots[1]?.targetTitle).toBeNull();
  });

  it('пустое место отдаёт пустой список слотов', async () => {
    const { service } = build({ storefronts: { listByPlace: vi.fn(async () => []) } });

    const view = await service.getAdmin('HOME', null, NOW);

    expect(view).toEqual({ place: 'HOME', categorySlug: null, slots: [] });
  });
});

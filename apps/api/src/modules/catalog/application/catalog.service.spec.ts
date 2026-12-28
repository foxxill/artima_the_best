import { describe, expect, it, vi } from 'vitest';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { SearchProjection } from '../../search/index.js';
import type { Shop, ShopsService } from '../../shops/index.js';
import type { Category } from '../domain/category.entity.js';
import type { CategoryRepository } from '../domain/category.repository.js';
import { encodeListingCursor } from '../domain/listing-cursor.js';
import type {
  ProductListQuery,
  ProductListRow,
  ProductWithVariants,
} from '../domain/product.entity.js';
import type { ProductRepository } from '../domain/product.repository.js';
import type { JoinedAttributeRow } from '../domain/product-attributes.js';
import type { StockRepository } from '../domain/stock.repository.js';
import type { TaxonomyDefinitionRecord, TaxonomyRepository } from '../domain/taxonomy.repository.js';
import { CatalogService } from './catalog.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

const category: Category = {
  id: 'cat-1',
  parentId: null,
  slug: 'pledy',
  name: 'Пледы',
  path: '/dom-i-interer/tekstil/pledy/',
  depth: 2,
  position: 0,
  isActive: true,
  seoTitle: null,
  seoDescription: null,
  heroText: null,
};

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

function listRow(id: string, shopId: string): ProductListRow {
  return {
    id,
    shopId,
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
    categorySlug: 'pledy',
    categoryName: 'Пледы',
  };
}

function productWithVariants(overrides: Partial<ProductWithVariants> = {}): ProductWithVariants {
  return {
    id: 'p1',
    shopId: 'shop-1',
    categoryId: 'cat-1',
    slug: 'pled',
    title: 'Плед',
    description: 'Описание пледа для теста',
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
    reviewState: 'NONE',
    qualityScore: null,
    qualityIssues: [],
    submittedAt: null,
    reviewDeadlineAt: null,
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

function callArgs<Args extends unknown[]>(fn: unknown, index: number): Args | undefined {
  return (fn as { mock: { calls: Args[] } }).mock.calls[index];
}

interface Stubs {
  products?: Partial<ProductRepository>;
  categories?: Partial<CategoryRepository>;
  taxonomy?: Partial<TaxonomyRepository>;
  shops?: Partial<ShopsService>;
  stock?: Partial<StockRepository>;
}

function build(stubs: Stubs = {}) {
  const products = {
    listPublished: vi.fn(async () => ({ rows: [], nextCursor: null })),
    listPublishedByIds: vi.fn(async () => []),
    listNewestPublishedByShopIds: vi.fn(async () => []),
    findByShopAndSlug: vi.fn(async () => productWithVariants()),
    findById: vi.fn(async () => productWithVariants()),
    findSellableVariants: vi.fn(async () => []),
    archiveSoldOutOneOfAKind: vi.fn(async () => [] as string[]),
    ...stubs.products,
  };
  const categories = {
    findAll: vi.fn(async () => [category]),
    findById: vi.fn(async () => category),
    findBySlug: vi.fn(async () => category),
    ...stubs.categories,
  };
  const shops = {
    getShopBySlug: vi.fn(async () => shop('shop-1')),
    getShopsByIds: vi.fn(async (ids: readonly string[]) => ids.map((id) => shop(id))),
    listActiveShopIds: vi.fn(async () => ['shop-1']),
    ...stubs.shops,
  };

  const projection = { applyCategories: vi.fn(async () => undefined) };
  const taxonomy = {
    listDefinitions: vi.fn(async () => []),
    findJoinedRows: vi.fn(async () => new Map()),
    ...stubs.taxonomy,
  };
  const stock = {
    listManualRestocks: vi.fn(async () => []),
    commitReservation: vi.fn(async () => ['p1']),
    ...stubs.stock,
  };
  const service = new CatalogService(
    products as unknown as ProductRepository,
    categories as unknown as CategoryRepository,
    taxonomy as unknown as TaxonomyRepository,
    stock as unknown as StockRepository,
    shops as unknown as ShopsService,
    projection as unknown as SearchProjection,
  );

  return { service, products, categories, taxonomy, shops, projection, stock };
}

describe('CatalogService.listCategories', () => {
  it('публикует снимок категорий в search', async () => {
    const { service, projection } = build();

    const tree = await service.listCategories();

    expect(tree).toHaveLength(1);
    expect(projection.applyCategories).toHaveBeenCalledWith([
      { slug: 'pledy', path: '/dom-i-interer/tekstil/pledy/', name: 'Пледы', isActive: true, position: 0 },
    ]);
  });
});

describe('CatalogService.listProducts', () => {
  it('запрашивает витринные мастерские и обогащает строки их данными', async () => {
    const rows = [listRow('p1', 'shop-1'), listRow('p2', 'shop-2')];
    const { service, products, shops } = build({
      products: { listPublished: vi.fn(async () => ({ rows, nextCursor: 'cursor-1' })) },
      shops: { listActiveShopIds: vi.fn(async () => ['shop-1', 'shop-2']) },
    });

    const page = await service.listProducts({ sort: 'new', inStock: 'false', limit: 24, attributes: {} });

    expect(page.items).toHaveLength(2);
    expect(page.items[0]).toMatchObject({
      id: 'p1',
      shopSlug: 'shop-1-slug',
      shopName: 'shop-1-name',
      category: { slug: 'pledy', name: 'Пледы' },
      tags: [],
    });
    expect(page.nextCursor).toBe('cursor-1');

    const query = callArgs<[ProductListQuery]>(products.listPublished, 0)?.[0];
    expect(query?.shopIds).toEqual(['shop-1', 'shop-2']);
    expect(shops.getShopsByIds).toHaveBeenCalledWith(['shop-1', 'shop-2']);
  });

  it('фильтр `shop` сужает до одной мастерской и не спрашивает список витринных', async () => {
    const { service, shops } = build({
      shops: { getShopBySlug: vi.fn(async () => shop('shop-7')) },
    });

    await service.listProducts({ shop: 'shop-7-slug', sort: 'new', inStock: 'false', limit: 24, attributes: {} });

    expect(shops.getShopBySlug).toHaveBeenCalledWith('shop-7-slug');
    expect(shops.listActiveShopIds).not.toHaveBeenCalled();
  });

  it('скрытую мастерскую в ответе отбрасывает, даже если строка пришла из SQL', async () => {
    const { service } = build({
      products: {
        listPublished: vi.fn(async () => ({ rows: [listRow('p1', 'shop-1')], nextCursor: null })),
      },
      shops: { getShopsByIds: vi.fn(async () => [shop('shop-1', { isHidden: true })]) },
    });

    const page = await service.listProducts({ sort: 'new', inStock: 'false', limit: 24, attributes: {} });

    expect(page.items).toEqual([]);
  });

  it('без витринных мастерских отдаёт пустую страницу и не ходит в SQL', async () => {
    const { service, products } = build({ shops: { listActiveShopIds: vi.fn(async () => []) } });

    const page = await service.listProducts({ sort: 'new', inStock: 'false', limit: 24, attributes: {} });

    expect(page).toEqual({ items: [], nextCursor: null });
    expect(products.listPublished).not.toHaveBeenCalled();
  });

  it('неизвестная категория — 404, битый курсор — 422', async () => {
    const unknownCategory = build({ categories: { findBySlug: vi.fn(async () => null) } });
    await expect(
      unknownCategory.service.listProducts({ category: 'nope', sort: 'new', inStock: 'false', limit: 24, attributes: {} }),
    ).rejects.toMatchObject({ code: 'CATEGORY_NOT_FOUND', httpStatus: 404 });

    const brokenCursor = build();
    await expect(
      brokenCursor.service.listProducts({
        cursor: 'not-a-cursor',
        sort: 'new',
        inStock: 'false',
        limit: 24,
        attributes: {},
      }),
    ).rejects.toMatchObject({ code: 'INVALID_CURSOR', httpStatus: 422 });
  });

  it('прокидывает теги и сортировку в репозиторий', async () => {
    const { service, products } = build();

    await service.listProducts({
      tags: ['лимит', 'кастом'],
      sort: 'price_asc',
      inStock: 'false',
      limit: 24,
      attributes: {},
    });

    const query = callArgs<[ProductListQuery]>(products.listPublished, 0)?.[0];
    expect(query?.tags).toEqual(['лимит', 'кастом']);
    expect(query?.sort).toBe('price_asc');
  });

  it('курсор другой сортировки — 422', async () => {
    const { service } = build();
    const cursor = encodeListingCursor({
      sort: 'price_asc',
      priceMinor: 100_000,
      id: '0199a0b1-c2d3-7456',
    });

    await expect(
      service.listProducts({ cursor, sort: 'new', inStock: 'false', limit: 24, attributes: {} }),
    ).rejects.toMatchObject({ code: 'INVALID_CURSOR', httpStatus: 422 });
  });
});

describe('CatalogService.getListItemsByIds', () => {
  it('сохраняет порядок ids, схлопывает дубли и отбрасывает скрытое', async () => {
    const rows = [listRow('p2', 'shop-1'), listRow('p1', 'shop-1'), listRow('p3', 'shop-2')];
    const { service, products } = build({
      products: { listPublishedByIds: vi.fn(async () => rows) },
      shops: {
        listActiveShopIds: vi.fn(async () => ['shop-1', 'shop-2']),
        getShopsByIds: vi.fn(async () => [shop('shop-1'), shop('shop-2', { isHidden: true })]),
      },
    });

    const items = await service.getListItemsByIds(['p1', 'p3', 'p2', 'p1']);

    expect(items.map((item) => item.id)).toEqual(['p1', 'p2']);
    expect(products.listPublishedByIds).toHaveBeenCalledWith(
      ['p1', 'p3', 'p2'],
      ['shop-1', 'shop-2'],
    );
  });

  it('пустой список и отсутствие витринных брендов не ходят в SQL', async () => {
    const empty = build();
    expect(await empty.service.getListItemsByIds([])).toEqual([]);
    expect(empty.products.listPublishedByIds).not.toHaveBeenCalled();

    const noShops = build({ shops: { listActiveShopIds: vi.fn(async () => []) } });
    expect(await noShops.service.getListItemsByIds(['p1'])).toEqual([]);
    expect(noShops.products.listPublishedByIds).not.toHaveBeenCalled();
  });
});

describe('CatalogService.listNewestByShops', () => {
  it('передаёт уникальные id брендов и лимит, отдаёт строки в порядке SQL', async () => {
    const rows = [listRow('p2', 'shop-1'), listRow('p1', 'shop-2')];
    const { service, products } = build({
      products: { listNewestPublishedByShopIds: vi.fn(async () => rows) },
    });

    const items = await service.listNewestByShops(['shop-1', 'shop-2', 'shop-1'], 24);

    expect(products.listNewestPublishedByShopIds).toHaveBeenCalledWith(
      ['shop-1', 'shop-2'],
      24,
    );
    expect(items.map((item) => item.id)).toEqual(['p2', 'p1']);
    expect(items[0]).toMatchObject({ shopSlug: 'shop-1-slug', category: { slug: 'pledy' } });
  });

  it('скрытую мастерскую отбрасывает, пустой список и нулевой лимит не ходят в SQL', async () => {
    const hidden = build({
      products: {
        listNewestPublishedByShopIds: vi.fn(async () => [listRow('p1', 'shop-1')]),
      },
      shops: { getShopsByIds: vi.fn(async () => [shop('shop-1', { isHidden: true })]) },
    });
    expect(await hidden.service.listNewestByShops(['shop-1'], 24)).toEqual([]);

    const empty = build();
    expect(await empty.service.listNewestByShops([], 24)).toEqual([]);
    expect(await empty.service.listNewestByShops(['shop-1'], 0)).toEqual([]);
    expect(empty.products.listNewestPublishedByShopIds).not.toHaveBeenCalled();
  });
});

describe('CatalogService.getProduct', () => {
  it('отдаёт карточку опубликованного товара с категорией и мастерской', async () => {
    const { service } = build();

    const card = await service.getProduct('shop-1-slug', 'pled');

    expect(card.product.slug).toBe('pled');
    expect(card.category.id).toBe('cat-1');
    expect(card.shop.id).toBe('shop-1');
  });

  it('недоступный товар — 410 PRODUCT_GONE с причиной и брендом (этап 2.5)', async () => {
    const draft = build({
      products: {
        findByShopAndSlug: vi.fn(async () => productWithVariants({ status: 'DRAFT' })),
      },
    });
    await expect(draft.service.getProduct('shop-1-slug', 'pled')).rejects.toMatchObject({
      code: 'PRODUCT_GONE',
      httpStatus: 410,
      meta: {
        productId: 'p1',
        reason: 'UNAVAILABLE',
        shop: { slug: 'shop-1-slug', name: 'shop-1-name' },
      },
    });

    const hidden = build({
      products: {
        findByShopAndSlug: vi.fn(async () => productWithVariants({ isHidden: true })),
      },
    });
    await expect(hidden.service.getProduct('shop-1-slug', 'pled')).rejects.toMatchObject({
      code: 'PRODUCT_GONE',
      httpStatus: 410,
    });

    const moderationHidden = build({
      products: {
        findByShopAndSlug: vi.fn(async () =>
          productWithVariants({ moderationHiddenAt: NOW, moderationNote: 'причина' }),
        ),
      },
    });
    await expect(moderationHidden.service.getProduct('shop-1-slug', 'pled')).rejects.toMatchObject({
      code: 'PRODUCT_GONE',
      httpStatus: 410,
    });
  });

  it('архивный товар с витрины отдаёт ссылку на архивную страницу', async () => {
    const archived = build({
      products: {
        findByShopAndSlug: vi.fn(async () => productWithVariants({ status: 'ARCHIVED' })),
      },
    });

    await expect(archived.service.getProduct('shop-1-slug', 'pled')).rejects.toMatchObject({
      code: 'PRODUCT_GONE',
      httpStatus: 410,
      meta: { reason: 'ARCHIVED', archiveUrl: '/archive/pled-p1' },
    });
  });

  it('несуществующий товар — по-прежнему 404', async () => {
    const missing = build({ products: { findByShopAndSlug: vi.fn(async () => null) } });

    await expect(missing.service.getProduct('shop-1-slug', 'nope')).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      httpStatus: 404,
    });
  });

  it('отдаёт характеристики с подписями, единицами и человекочитаемыми опциями', async () => {
    const definitions: TaxonomyDefinitionRecord[] = [
      {
        id: 'd-material',
        categoryId: 'cat-1',
        categoryPath: '/dom-i-interer/tekstil/pledy/',
        code: 'material',
        name: 'Материал',
        help: null,
        type: 'MULTISELECT',
        unit: null,
        isRequired: false,
        isFilterable: true,
        includeDescendants: true,
        position: 0,
        isActive: true,
        options: [
          {
            id: 'o1',
            definitionId: 'd-material',
            slug: 'hlopok',
            value: 'Хлопок',
            synonyms: [],
            position: 0,
            isActive: true,
          },
        ],
      },
      {
        id: 'd-god',
        categoryId: 'cat-1',
        categoryPath: '/dom-i-interer/tekstil/pledy/',
        code: 'god',
        name: 'Год',
        help: null,
        type: 'NUMBER',
        unit: 'год',
        isRequired: false,
        isFilterable: true,
        includeDescendants: true,
        position: 1,
        isActive: true,
        options: [],
      },
    ];
    const rows: JoinedAttributeRow[] = [
      {
        definitionId: 'd-material',
        optionId: 'o1',
        optionSlug: 'hlopok',
        code: 'material',
        type: 'MULTISELECT',
        valueText: null,
        valueNumber: null,
        valueBool: null,
        valueLength: null,
        valueWidth: null,
        valueHeight: null,
      },
      {
        definitionId: 'd-god',
        optionId: null,
        optionSlug: null,
        code: 'god',
        type: 'NUMBER',
        valueText: null,
        valueNumber: 2021,
        valueBool: null,
        valueLength: null,
        valueWidth: null,
        valueHeight: null,
      },
    ];
    const { service } = build({
      taxonomy: {
        listDefinitions: vi.fn(async () => definitions),
        findJoinedRows: vi.fn(async () => new Map([['p1', rows]])),
      },
    });

    const card = await service.getProduct('shop-1-slug', 'pled');

    expect(card.attributes).toEqual([
      {
        code: 'material',
        name: 'Материал',
        type: 'MULTISELECT',
        unit: null,
        value: ['Хлопок'],
      },
      { code: 'god', name: 'Год', type: 'NUMBER', unit: 'год', value: 2021 },
    ]);
  });

  it('товар без значений отдаёт пустой список характеристик', async () => {
    const { service } = build();

    const card = await service.getProduct('shop-1-slug', 'pled');

    expect(card.attributes).toEqual([]);
  });
});

describe('CatalogService.getProductById (этап 4.1)', () => {
  it('отдаёт карточку опубликованного товара по id через витринные правила бренда', async () => {
    const { service, shops } = build();

    const card = await service.getProductById('p1');

    expect(card.product.id).toBe('p1');
    expect(card.category.id).toBe('cat-1');
    expect(card.shop.id).toBe('shop-1');
    expect(shops.getShopBySlug).toHaveBeenCalledWith('shop-1-slug');
  });

  it('недоступный товар — 410 PRODUCT_GONE с причиной и брендом', async () => {
    const draft = build({
      products: { findById: vi.fn(async () => productWithVariants({ status: 'DRAFT' })) },
    });

    await expect(draft.service.getProductById('p1')).rejects.toMatchObject({
      code: 'PRODUCT_GONE',
      httpStatus: 410,
      meta: {
        productId: 'p1',
        reason: 'UNAVAILABLE',
        shop: { slug: 'shop-1-slug', name: 'shop-1-name' },
      },
    });
  });

  it('несуществующий товар и товар без бренда — 404', async () => {
    const missing = build({ products: { findById: vi.fn(async () => null) } });
    await expect(missing.service.getProductById('nope')).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      httpStatus: 404,
    });

    const orphan = build({ shops: { getShopsByIds: vi.fn(async () => []) } });
    await expect(orphan.service.getProductById('p1')).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      httpStatus: 404,
    });
  });

  it('приостановленный бренд отдаёт публичное состояние SYS-10 как есть', async () => {
    const suspended = build({
      shops: {
        getShopBySlug: vi.fn(async () => {
          throw DomainError.gone('SHOP_SUSPENDED', 'Бренд временно не принимает заказы', {
            shopId: 'shop-1',
            slug: 'shop-1-slug',
            name: 'shop-1-name',
          });
        }),
      },
    });

    await expect(suspended.service.getProductById('p1')).rejects.toMatchObject({
      code: 'SHOP_SUSPENDED',
      httpStatus: 410,
    });
  });
});

describe('CatalogService.getArchiveCard (этап 2.5)', () => {
  it('архивный товар с витрины отдаёт карточку, бренд и признак «продано»', async () => {
    const { service } = build({
      products: {
        findById: vi.fn(async () =>
          productWithVariants({ status: 'ARCHIVED', salesCount: 1 }),
        ),
      },
    });

    const card = await service.getArchiveCard('p1');

    expect(card.product.id).toBe('p1');
    expect(card.category.id).toBe('cat-1');
    expect(card.shop?.id).toBe('shop-1');
    expect(card.sold).toBe(true);
    expect(card.archivePath).toBe('/archive/pled-p1');
  });

  it('ручной архив без продаж — «продано» = false', async () => {
    const { service } = build({
      products: {
        findById: vi.fn(async () => productWithVariants({ status: 'ARCHIVED', salesCount: 0 })),
      },
    });

    await expect(service.getArchiveCard('p1')).resolves.toMatchObject({ sold: false });
  });

  it('черновик, опубликованный и скрытый модератором — 404', async () => {
    for (const overrides of [
      { status: 'DRAFT' as const },
      { status: 'PUBLISHED' as const },
      { status: 'ARCHIVED' as const, moderationHiddenAt: NOW },
      { status: 'ARCHIVED' as const, publishedAt: null },
    ]) {
      const { service } = build({
        products: { findById: vi.fn(async () => productWithVariants(overrides)) },
      });
      await expect(service.getArchiveCard('p1')).rejects.toMatchObject({
        code: 'PRODUCT_NOT_FOUND',
        httpStatus: 404,
      });
    }
  });

  it('несуществующий товар — 404', async () => {
    const { service } = build({ products: { findById: vi.fn(async () => null) } });

    await expect(service.getArchiveCard('nope')).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      httpStatus: 404,
    });
  });

  it('неактивный бренд не показывается на архивной странице', async () => {
    const { service } = build({
      products: {
        findById: vi.fn(async () => productWithVariants({ status: 'ARCHIVED' })),
      },
      shops: {
        getShopsByIds: vi.fn(async (ids: readonly string[]) =>
          ids.map((id) => shop(id, { status: 'SUSPENDED' })),
        ),
      },
    });

    await expect(service.getArchiveCard('p1')).resolves.toMatchObject({ shop: null });
  });
});

describe('CatalogService.commit (этап 2.5)', () => {
  it('после списания остатка архивирует проданный единственный экземпляр', async () => {
    const { service, products, stock } = build();

    const ids = await service.commit('order-1');

    expect(ids).toEqual(['p1']);
    expect(stock.commitReservation).toHaveBeenCalledWith('order-1', undefined);
    expect(products.archiveSoldOutOneOfAKind).toHaveBeenCalledWith(['p1'], undefined);
  });

  it('без позиций в заказе автоархив не запускается', async () => {
    const { service, products } = build({ stock: { commitReservation: vi.fn(async () => []) } });

    await expect(service.commit('order-2')).resolves.toEqual([]);
    expect(products.archiveSoldOutOneOfAKind).not.toHaveBeenCalled();
  });
});

describe('CatalogService.listRestockedProducts', () => {
  const since = new Date('2026-01-01T00:00:00.000Z');

  it('схлопывает повторы по товару и отбрасывает невидимые товары', async () => {
    const newest = new Date('2026-01-02T10:00:00.000Z');
    const older = new Date('2026-01-02T09:00:00.000Z');
    const { service, stock } = build({
      stock: {
        listManualRestocks: vi.fn(async () => [
          { productId: 'p1', restockedAt: newest },
          { productId: 'p1', restockedAt: older },
          { productId: 'hidden', restockedAt: older },
        ]),
      },
      products: {
        listPublishedByIds: vi.fn(async (ids: readonly string[], shopIds: readonly string[]) =>
          ids
            .filter((id) => id !== 'hidden' && shopIds.includes('shop-1'))
            .map((id) => listRow(id, 'shop-1')),
        ),
      },
    });

    const items = await service.listRestockedProducts(since, 5);

    expect(stock.listManualRestocks).toHaveBeenCalledWith(since, 20);
    expect(items.map((item) => item.product.id)).toEqual(['p1']);
    expect(items[0]?.restockedAt).toEqual(newest);
  });

  it('без движений остатка не ходит за товарами', async () => {
    const { service, products } = build();

    expect(await service.listRestockedProducts(since, 5)).toEqual([]);
    expect(products.listPublishedByIds).not.toHaveBeenCalled();
  });

  it('нулевой лимит — пустой ответ без чтения остатков', async () => {
    const { service, stock } = build();

    expect(await service.listRestockedProducts(since, 0)).toEqual([]);
    expect(stock.listManualRestocks).not.toHaveBeenCalled();
  });
});


import { describe, expect, it, vi } from 'vitest';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { ProductOrdersPort } from '../../../shared/kernel/orders/product-orders.port.js';
import { UnitOfWork } from '../../../shared/kernel/persistence/unit-of-work.js';
import type { MediaService } from '../../media/index.js';
import type { SearchProjection } from '../../search/index.js';
import type { Shop, ShopsService } from '../../shops/index.js';
import type { Category } from '../domain/category.entity.js';
import type { CategoryRepository } from '../domain/category.repository.js';
import type { ProductVariant, ProductWithVariants } from '../domain/product.entity.js';
import type { ProductRepository, ProductImageSource } from '../domain/product.repository.js';
import type {
  JoinedAttributeRow,
  ProductAttributeRow,
} from '../domain/product-attributes.js';
import type { StockRepository } from '../domain/stock.repository.js';
import type {
  TaxonomyDefinitionRecord,
  TaxonomyRepository,
} from '../domain/taxonomy.repository.js';
import { SellerCatalogService } from './seller-catalog.service.js';
import type { ProductReviewService } from './product-review.service.js';

const NOW = new Date('2026-01-01T00:00:00.000Z');

const shop: Shop = {
  id: 'shop-1',
  ownerUserId: 'u1',
  slug: 'anna-shop',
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
};

function variant(overrides: Partial<ProductVariant> = {}): ProductVariant {
  return {
    id: 'v1',
    productId: 'p1',
    shopId: 'shop-1',
    title: 'Серый 130x170',
    attributes: {},
    axisValues: {},
    sku: null,
    imageMediaId: null,
    priceMinor: 450_000,
    stockQty: 3,
    reservedQty: 0,
    version: 1,
    isDefault: true,
    isActive: true,
    leadTimeDays: null,
    ...overrides,
  };
}

function product(overrides: Partial<ProductWithVariants> = {}): ProductWithVariants {
  return {
    id: 'p1',
    shopId: 'shop-1',
    categoryId: 'cat-1',
    slug: 'pled-merinos',
    title: 'Плед из мериноса',
    description: 'Тёплый плед крупной вязки',
    materials: ['шерсть'],
    tags: [],
    imageUrls: [],
    imageCardUrls: [],
    imageThumbUrls: [],
    imageMediaIds: [],
    status: 'DRAFT',
    isHidden: false,
    moderationHiddenAt: null,
    moderationNote: null,
    reviewState: 'NONE',
    qualityScore: null,
    qualityIssues: [],
    submittedAt: null,
    reviewDeadlineAt: null,
    publishedAt: null,
    priceFromMinor: 450_000,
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
    variants: [variant()],
    ...overrides,
  };
}

interface Stubs {
  products?: Partial<ProductRepository>;
  categories?: Partial<CategoryRepository>;
  taxonomy?: Partial<TaxonomyRepository>;
  stock?: Partial<StockRepository>;
  media?: Partial<MediaService>;
  orders?: Partial<ProductOrdersPort>;
  shop?: Shop;
}

function build(stubs: Stubs = {}) {
  const products = {
    listByShop: vi.fn(async () => [product()]),
    create: vi.fn(async () => product()),
    update: vi.fn(async () => product()),
    findByShopAndId: vi.fn(async () => product()),
    findByShopAndSlug: vi.fn(async () => null),
    publish: vi.fn(async () => product({ status: 'PUBLISHED', publishedAt: NOW })),
    setStatus: vi.fn(async (_shopId: string, _id: string, status: string) =>
      product({ status: status as ProductWithVariants['status'] }),
    ),
    setHidden: vi.fn(async (_shopId: string, _id: string, isHidden: boolean) =>
      product({ isHidden }),
    ),
    syncVariants: vi.fn(async () => [variant()]),
    setPriceFrom: vi.fn(async () => undefined),
    findImages: vi.fn(async () => [] as ProductImageSource[]),
    findLatestDecisionReasons: vi.fn(async () => new Map()),
    setScheduledPublishAt: vi.fn(async () => product({ scheduledPublishAt: new Date() })),
    listScheduledDue: vi.fn(async () => [] as ProductWithVariants[]),
    delete: vi.fn(async () => true),
    ...stubs.products,
  };
  const categories = {
    findById: vi.fn(async () => ({
      id: 'cat-1',
      parentId: null,
      slug: 'pledy',
      name: 'Пледы',
      path: '/dom-i-interer/tekstil/pledy/',
      depth: 2,
      position: 0,
    })),
    ...stubs.categories,
  };
  const taxonomy = {
    listDefinitions: vi.fn(async () => []),
    findValueRows: vi.fn(async () => []),
    findJoinedRows: vi.fn(async () => new Map()),
    ...stubs.taxonomy,
  };
  const stock = { adjustStock: vi.fn(async () => variant({ stockQty: 5 })), ...stubs.stock };
  const shops = {
    getMyShop: vi.fn(async () => stubs.shop ?? shop),
    getShopsByIds: vi.fn(async (ids: readonly string[]) =>
      ids.map(() => stubs.shop ?? shop),
    ),
  };
  const media = {
    assertAttachable: vi.fn(async () => undefined),
    syncProductMedia: vi.fn(async () => undefined),
    getPublicUrls: vi.fn(async () => new Map()),
    detachProductMedia: vi.fn(async () => undefined),
    ...stubs.media,
  };
  const orders = { hasOrders: vi.fn(async () => false), ...stubs.orders };
  const uow = {
    run: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => callback({})),
  };
  const projection = {
    apply: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
  };
  const review = { runAutoCheck: vi.fn(async () => ({ reviewState: 'AUTO_REVIEW' as const, qualityScore: 100, issues: [] })) };

  const service = new SellerCatalogService(
    products as unknown as ProductRepository,
    categories as unknown as CategoryRepository,
    taxonomy as unknown as TaxonomyRepository,
    stock as unknown as StockRepository,
    shops as unknown as ShopsService,
    media as unknown as MediaService,
    uow as unknown as UnitOfWork,
    projection as unknown as SearchProjection,
    review as unknown as ProductReviewService,
    orders as unknown as ProductOrdersPort,
  );

  return {
    service,
    products,
    categories,
    taxonomy,
    stock,
    shops,
    media,
    orders,
    uow,
    projection,
    review,
  };
}

const createBody = {
  categoryId: 'cat-1',
  slug: 'pled-merinos',
  title: 'Плед из мериноса',
  description: 'Тёплый плед крупной вязки',
  materials: ['шерсть'],
  tags: [],
  imageUrls: [],
  imageMediaIds: [],
  variants: [
    { title: 'Бежевый', priceMinor: 520_000, stockQty: 2, attributes: {}, axisValues: {} },
    { title: 'Серый', priceMinor: 450_000, stockQty: 3, attributes: {}, axisValues: {} },
  ],
};

/** Аргументы вызова мока: типы репозитория не знают про `mock`, тест знает. */
function callArgs<Args extends unknown[]>(fn: unknown, index: number): Args | undefined {
  const calls = (fn as { mock: { calls: Args[] } }).mock.calls;
  return calls[index];
}

describe('SellerCatalogService', () => {
  it('считает priceFromMinor по вариантам и делает первый вариант основным', async () => {
    const { service, products } = build();

    await service.createProduct('u1', createBody);

    const created = callArgs<
      [{ priceFromMinor: number; shopId: string; variants: Array<{ isDefault: boolean; title: string }> }]
    >(products.create, 0)?.[0];
    expect(created?.priceFromMinor).toBe(450_000);
    expect(created?.shopId).toBe('shop-1');
    expect(created?.variants.map((item) => [item.title, item.isDefault])).toEqual([
      ['Бежевый', true],
      ['Серый', false],
    ]);
  });

  it('без slug строит адрес из названия товара', async () => {
    const { service, products } = build();

    await service.createProduct('u1', { ...createBody, slug: undefined });

    const created = callArgs<[{ slug: string }]>(products.create, 0)?.[0];
    expect(created?.slug).toBe('pled-iz-merinosa');
  });

  it('занятый адрес получает следующий суффикс', async () => {
    const { service, products } = build({
      products: {
        findByShopAndSlug: vi.fn(async (_shopId: string, slug: string) =>
          slug === 'pled-iz-merinosa' ? product() : null,
        ),
      },
    });

    await service.createProduct('u1', { ...createBody, slug: undefined });

    const created = callArgs<[{ slug: string }]>(products.create, 0)?.[0];
    expect(created?.slug).toBe('pled-iz-merinosa-2');
  });

  it('явный slug используется как есть, свободный адрес не ищется', async () => {
    const { service, products } = build();

    await service.createProduct('u1', createBody);

    const created = callArgs<[{ slug: string }]>(products.create, 0)?.[0];
    expect(created?.slug).toBe('pled-merinos');
    expect(products.findByShopAndSlug).not.toHaveBeenCalled();
  });

  it('проигранную гонку за адрес переживает повтором с другим slug', async () => {
    const conflict = DomainError.conflict('PRODUCT_SLUG_TAKEN', 'Этот адрес товара уже занят');
    const { service, products, media } = build({
      products: {
        create: vi
          .fn()
          .mockRejectedValueOnce(conflict)
          .mockImplementation(async () => product()),
      },
    });

    await service.createProduct('u1', { ...createBody, slug: undefined });

    expect(products.create).toHaveBeenCalledTimes(2);
    // MediaUsage привязан к productId и между попытками не снимается.
    expect(media.syncProductMedia).toHaveBeenCalledTimes(1);
  });

  it('если свободный адрес так и не нашёлся — ошибка и компенсация MediaUsage', async () => {
    const conflict = DomainError.conflict('PRODUCT_SLUG_TAKEN', 'Этот адрес товара уже занят');
    const { service, products, media } = build({
      products: {
        create: vi.fn(async () => {
          throw conflict;
        }),
      },
    });

    await expect(
      service.createProduct('u1', { ...createBody, slug: undefined }),
    ).rejects.toMatchObject({ code: 'PRODUCT_SLUG_TAKEN' });

    expect(products.create).toHaveBeenCalledTimes(3);
    expect(media.syncProductMedia).toHaveBeenLastCalledWith('u1', expect.any(String), []);
  });

  it('отклоняет неизвестную категорию, не создавая товар', async () => {
    const { service, products } = build({ categories: { findById: vi.fn(async () => null) } });

    await expect(service.createProduct('u1', createBody)).rejects.toMatchObject({
      code: 'CATEGORY_NOT_FOUND',
      httpStatus: 422,
    });
    expect(products.create).not.toHaveBeenCalled();
  });

  it('не публикует товар в неактивной мастерской', async () => {
    const { service } = build({ shop: { ...shop, status: 'SUSPENDED' } });

    await expect(service.publishProduct('u1', 'p1')).rejects.toMatchObject({
      code: 'SHOP_NOT_ACTIVE',
      httpStatus: 412,
    });
  });

  it('не публикует товар без активных вариантов', async () => {
    const { service } = build({
      products: {
        findByShopAndId: vi.fn(async () => product({ variants: [variant({ isActive: false })] })),
      },
    });

    await expect(service.publishProduct('u1', 'p1')).rejects.toMatchObject({
      code: 'NO_ACTIVE_VARIANTS',
      httpStatus: 422,
    });
  });

  it('повторная публикация идемпотентна и не сдвигает publishedAt', async () => {
    const publishedAt = new Date('2026-01-02T00:00:00.000Z');
    const { service, products } = build({
      products: {
        findByShopAndId: vi.fn(async () =>
          product({ status: 'PUBLISHED', publishedAt, priceFromMinor: 450_000 }),
        ),
      },
    });

    const result = await service.publishProduct('u1', 'p1');

    expect(result.publishedAt).toBe(publishedAt);
    expect(products.publish).not.toHaveBeenCalled();
  });

  it('ставит publishedAt при первой публикации', async () => {
    const { service, products } = build();

    await service.publishProduct('u1', 'p1');

    const args = callArgs<[string, string, number, Date | null]>(products.publish, 0);
    expect(args?.[0]).toBe('shop-1');
    expect(args?.[1]).toBe('p1');
    expect(args?.[2]).toBe(450_000);
    expect(args?.[3]).toBeInstanceOf(Date);
  });

  it('снимает товар с публикации и обновляет проекцию', async () => {
    const { service, products, projection } = build({
      products: { findByShopAndId: vi.fn(async () => product({ status: 'PUBLISHED', publishedAt: NOW })) },
    });

    const result = await service.unpublishProduct('u1', 'p1');

    expect(result.status).toBe('DRAFT');
    expect(products.setStatus).toHaveBeenCalledWith('shop-1', 'p1', 'DRAFT', expect.anything());
    expect(projection.apply).toHaveBeenCalledWith(expect.objectContaining({ productId: 'p1' }), expect.anything());
  });

  it('снятие с публикации черновика идемпотентно', async () => {
    const { service, products } = build();

    const result = await service.unpublishProduct('u1', 'p1');

    expect(result.status).toBe('DRAFT');
    expect(products.setStatus).not.toHaveBeenCalled();
  });

  it('архивирует и восстанавливает товар', async () => {
    const archived = build({
      products: {
        findByShopAndId: vi.fn(async () => product({ status: 'PUBLISHED', publishedAt: NOW })),
      },
    });

    await archived.service.archiveProduct('u1', 'p1');
    expect(archived.products.setStatus).toHaveBeenCalledWith(
      'shop-1',
      'p1',
      'ARCHIVED',
      expect.anything(),
    );

    const restored = build({
      products: { findByShopAndId: vi.fn(async () => product({ status: 'ARCHIVED' })) },
    });
    const result = await restored.service.restoreProduct('u1', 'p1');
    expect(result.status).toBe('DRAFT');
    expect(restored.products.setStatus).toHaveBeenCalledWith(
      'shop-1',
      'p1',
      'DRAFT',
      expect.anything(),
    );
  });

  it('не публикует архивный товар без restore', async () => {
    const { service, products } = build({
      products: { findByShopAndId: vi.fn(async () => product({ status: 'ARCHIVED' })) },
    });

    await expect(service.publishProduct('u1', 'p1')).rejects.toMatchObject({
      code: 'INVALID_STATUS_TRANSITION',
      httpStatus: 412,
    });
    expect(products.publish).not.toHaveBeenCalled();
  });

  it('скрывает товар из витрины без смены статуса', async () => {
    const { service, products, projection } = build();

    const result = await service.setProductVisibility('u1', 'p1', true);

    expect(result.isHidden).toBe(true);
    expect(products.setHidden).toHaveBeenCalledWith('shop-1', 'p1', true, expect.anything());
    expect(projection.apply).toHaveBeenCalledWith(expect.objectContaining({ productId: 'p1' }), expect.anything());
  });

  it('не даёт править вариант из чужого товара', async () => {
    const { service, stock } = build();

    await expect(
      service.adjustStock('u1', 'p1', 'variant-from-another-product', { stockQty: 1 }),
    ).rejects.toMatchObject({ code: 'VARIANT_NOT_FOUND', httpStatus: 404 });
    expect(stock.adjustStock).not.toHaveBeenCalled();
  });

  it('правка чужого товара — 404', async () => {
    const { service } = build({ products: { update: vi.fn(async () => null) } });

    await expect(service.updateProduct('u1', 'p1', { title: 'Новое' })).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      httpStatus: 404,
    });
  });

  it('собирает галерею: файлы media первыми, внешние ссылки следом', async () => {
    const { service, products, media } = build({
      media: {
        getPublicUrls: vi.fn(
          async () =>
            new Map([
              [
                'm1',
                {
                  full: 'https://cdn.example.com/m1/full.webp',
                  card: 'https://cdn.example.com/m1/card.webp',
                  thumb: 'https://cdn.example.com/m1/thumb.webp',
                },
              ],
            ]),
        ),
      },
    });

    await service.createProduct('u1', {
      ...createBody,
      imageMediaIds: ['m1'],
      imageUrls: ['https://example.com/photo.png'],
    });

    const created = callArgs<
      [
        {
          images: Array<{
            mediaId: string | null;
            externalUrl: string | null;
            url: string;
            cardUrl: string;
            thumbUrl: string;
            position: number;
            isCover: boolean;
            alt: string | null;
          }>;
        },
      ]
    >(products.create, 0)?.[0];

    expect(created?.images).toEqual([
      {
        mediaId: 'm1',
        externalUrl: null,
        url: 'https://cdn.example.com/m1/full.webp',
        cardUrl: 'https://cdn.example.com/m1/card.webp',
        thumbUrl: 'https://cdn.example.com/m1/thumb.webp',
        position: 0,
        isCover: true,
        alt: null,
      },
      {
        mediaId: null,
        externalUrl: 'https://example.com/photo.png',
        url: 'https://example.com/photo.png',
        cardUrl: 'https://example.com/photo.png',
        thumbUrl: 'https://example.com/photo.png',
        position: 1,
        isCover: false,
        alt: null,
      },
    ]);
    expect(media.syncProductMedia).toHaveBeenCalledWith('u1', expect.any(String), ['m1']);
  });

  it('не привязывает чужой файл: ошибка media не создаёт товар', async () => {
    const { service, products } = build({
      media: {
        assertAttachable: vi.fn(async () => {
          throw Object.assign(new Error('Файл не найден'), {
            code: 'MEDIA_NOT_FOUND',
            httpStatus: 404,
          });
        }),
      },
    });

    await expect(
      service.createProduct('u1', { ...createBody, imageMediaIds: ['m-foreign'] }),
    ).rejects.toMatchObject({ code: 'MEDIA_NOT_FOUND', httpStatus: 404 });
    expect(products.create).not.toHaveBeenCalled();
  });

  it('правка цены варианта не создаёт задачу эмбеддинга', async () => {
    const { service, products, projection } = build({
      products: { syncVariants: vi.fn(async () => [variant({ priceMinor: 500_000 })]) },
    });

    await service.updateProduct('u1', 'p1', {
      variants: [{ id: 'v1', title: 'Серый 130x170', priceMinor: 500_000, attributes: {}, axisValues: {} }],
    });

    expect(products.setPriceFrom).toHaveBeenCalledWith('p1', 500_000, expect.anything());
    expect(projection.apply).toHaveBeenCalledWith(expect.objectContaining({ productId: 'p1' }), expect.objectContaining({ requestEmbedding: false }));
    expect(projection.apply).toHaveBeenCalledWith(expect.objectContaining({ productId: 'p1' }), expect.anything());
  });

  it('правка названия варианта ставит задачу пересчёта', async () => {
    const { service, projection } = build();

    await service.updateProduct('u1', 'p1', {
      variants: [{ id: 'v1', title: 'Серый XL', priceMinor: 450_000, attributes: {}, axisValues: {} }],
    });

    expect(projection.apply).toHaveBeenCalledWith(expect.objectContaining({ productId: 'p1' }), expect.objectContaining({ requestEmbedding: true }));
  });

  it('правка остатка через варианты идёт через StockRepository в той же транзакции', async () => {
    const { service, stock, projection } = build();

    await service.updateProduct('u1', 'p1', {
      variants: [{ id: 'v1', title: 'Серый 130x170', priceMinor: 450_000, stockQty: 7, attributes: {}, axisValues: {} }],
    });

    expect(stock.adjustStock).toHaveBeenCalledWith(
      'v1',
      { stockQty: 7, note: 'Правка товара' },
      expect.anything(),
    );
    expect(projection.apply).toHaveBeenCalledWith(expect.objectContaining({ productId: 'p1' }), expect.objectContaining({ requestEmbedding: false }));
  });

  it('публикация ставит задачу и обновляет проекцию в транзакции', async () => {
    const { service, projection } = build();

    await service.publishProduct('u1', 'p1');

    expect(projection.apply).toHaveBeenCalledWith(expect.objectContaining({ productId: 'p1' }), expect.objectContaining({ requestEmbedding: true }));
    expect(projection.apply).toHaveBeenCalledWith(expect.objectContaining({ productId: 'p1' }), expect.anything());
  });

  it('изменение остатка обновляет проекцию без задачи пересчёта', async () => {
    const { service, projection } = build();

    await service.adjustStock('u1', 'p1', 'v1', { stockQty: 0 });

    expect(projection.apply).toHaveBeenCalledWith(expect.objectContaining({ productId: 'p1' }), expect.anything());
    expect(projection.apply).toHaveBeenCalledWith(expect.objectContaining({ productId: 'p1' }), expect.objectContaining({ requestEmbedding: false }));
  });

  it('отклоняет правку без активных вариантов', async () => {
    const { service } = build({
      products: { syncVariants: vi.fn(async () => []) },
    });

    await expect(
      service.updateProduct('u1', 'p1', {
        variants: [{ title: 'Новый', priceMinor: 100_000, attributes: {}, axisValues: {} }],
      }),
    ).rejects.toMatchObject({ code: 'NO_ACTIVE_VARIANTS', httpStatus: 422 });
  });

  it('createProduct прокидывает оси, SKU и фото варианта в репозиторий', async () => {
    const { service, products } = build();

    await service.createProduct('u1', {
      ...createBody,
      variants: [
        {
          title: 'Белый S',
          priceMinor: 450_000,
          stockQty: 1,
          attributes: {},
          axisValues: { Цвет: 'Белый', Размер: 'S' },
          sku: ' SKU-1 ',
          imageMediaId: null,
        },
      ],
    });

    const draft = callArgs<[Parameters<ProductRepository['create']>[0]]>(products.create, 0)?.[0];
    expect(draft?.variants[0]).toMatchObject({
      axisValues: { Цвет: 'Белый', Размер: 'S' },
      sku: 'SKU-1',
      imageMediaId: null,
    });
  });

  it('фото варианта не из галереи — 422 VARIANT_IMAGE_INVALID, syncVariants не вызван', async () => {
    const { service, products } = build();

    await expect(
      service.updateProduct('u1', 'p1', {
        variants: [
          {
            id: 'v1',
            title: 'Серый 130x170',
            priceMinor: 450_000,
            attributes: {},
            axisValues: {},
            imageMediaId: 'm-foreign',
          },
        ],
      }),
    ).rejects.toMatchObject({ code: 'VARIANT_IMAGE_INVALID', httpStatus: 422 });
    expect(products.syncVariants).not.toHaveBeenCalled();
  });
});

describe('SellerCatalogService.bulkUpdate', () => {
  it('массово скрывает товары и ставит срок изготовления', async () => {
    const { service, products } = build();

    const result = await service.bulkUpdate('u1', {
      productIds: ['p1', 'p2', 'p1'],
      patch: { isHidden: true, leadTimeDays: 5 },
    });

    expect(result.updated).toEqual(['p1', 'p2']);
    expect(result.failed).toEqual([]);
    expect(products.setHidden).toHaveBeenCalledTimes(2);
    expect(products.update).toHaveBeenCalledTimes(2);
    expect(callArgs<[string, string, { leadTimeDays?: number }]>(products.update, 0)?.[2]).toEqual({
      leadTimeDays: 5,
    });
  });

  it('ошибка по товару не обрывает пачку и попадает в `failed`', async () => {
    const { service } = build({
      products: {
        findByShopAndId: vi.fn(async (_shopId: string, id: string) =>
          id === 'p1' ? product() : null,
        ),
      },
    });

    const result = await service.bulkUpdate('u1', {
      productIds: ['p1', 'alien'],
      action: 'archive',
    });

    expect(result.updated).toEqual(['p1']);
    expect(result.failed).toEqual([{ productId: 'alien', code: 'PRODUCT_NOT_FOUND' }]);
  });

  it('публикация при неактивном бренде — `SHOP_NOT_ACTIVE` в `failed`', async () => {
    const { service } = build({ shop: { ...shop, status: 'SUSPENDED' } });

    const result = await service.bulkUpdate('u1', { productIds: ['p1'], action: 'publish' });

    expect(result.updated).toEqual([]);
    expect(result.failed).toEqual([{ productId: 'p1', code: 'SHOP_NOT_ACTIVE' }]);
  });

  it('несуществующая категория — 422 до цикла, товары не трогаются', async () => {
    const { service, products } = build({ categories: { findById: vi.fn(async () => null) } });

    await expect(
      service.bulkUpdate('u1', {
        productIds: ['p1'],
        patch: { categoryId: '00000000-0000-7000-8000-000000000000' },
      }),
    ).rejects.toMatchObject({ code: 'CATEGORY_NOT_FOUND', httpStatus: 422 });
    expect(products.update).not.toHaveBeenCalled();
    expect(products.setHidden).not.toHaveBeenCalled();
  });
});

describe('SellerCatalogService.duplicateProduct', () => {
  const mediaUrls = new Map([
    ['m1', { full: 'https://cdn/full.webp', card: 'https://cdn/card.webp', thumb: 'https://cdn/thumb.webp' }],
  ]);

  function duplicateStubs() {
    return {
      products: {
        findByShopAndId: vi.fn(async () => product()),
        findImages: vi.fn(async () => [
          { mediaId: 'm1', externalUrl: null, position: 0, isCover: true, alt: null },
          {
            mediaId: null,
            externalUrl: 'https://example.com/second.webp',
            position: 1,
            isCover: false,
            alt: 'второй кадр',
          },
        ]),
      },
      media: { getPublicUrls: vi.fn(async () => mediaUrls) },
    };
  }

  it('создаёт черновик без остатка, с новым названием и галереей в исходном порядке', async () => {
    const stubs = duplicateStubs();
    const { service, products, media } = build(stubs);

    await service.duplicateProduct('u1', 'p1');

    const draft = callArgs<[Parameters<ProductRepository['create']>[0]]>(products.create, 0)?.[0];
    expect(draft?.title).toBe('Плед из мериноса (копия)');
    expect(draft?.variants).toEqual([
      expect.objectContaining({ stockQty: 0, isActive: true, isDefault: true }),
    ]);
    expect(draft?.images).toEqual([
      expect.objectContaining({ mediaId: 'm1', url: 'https://cdn/full.webp', position: 0, isCover: true }),
      expect.objectContaining({ mediaId: null, url: 'https://example.com/second.webp', position: 1 }),
    ]);
    expect(media.syncProductMedia).toHaveBeenCalledWith('u1', 'p1', ['m1']);
  });

  it('безлимит копируется как безлимит, конечный остаток — как 0', async () => {
    const stubs = duplicateStubs();
    const { service, products } = build({
      ...stubs,
      products: {
        ...stubs.products,
        findByShopAndId: vi.fn(async () =>
          product({
            variants: [
              variant({ id: 'v1', title: 'Безлимит', stockQty: null }),
              variant({ id: 'v2', title: 'Конечный', stockQty: 4, isDefault: false }),
            ],
          }),
        ),
      },
    });

    await service.duplicateProduct('u1', 'p1');

    const draft = callArgs<[Parameters<ProductRepository['create']>[0]]>(products.create, 0)?.[0];
    expect(draft?.variants.map((item) => item.stockQty)).toEqual([null, 0]);
  });

  it('чужой товар — 404 PRODUCT_NOT_FOUND', async () => {
    const stubs = duplicateStubs();
    const { service } = build({
      ...stubs,
      products: { ...stubs.products, findByShopAndId: vi.fn(async () => null) },
    });

    await expect(service.duplicateProduct('u1', 'alien')).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      httpStatus: 404,
    });
  });

  it('без активных вариантов — 422 NO_ACTIVE_VARIANTS', async () => {
    const stubs = duplicateStubs();
    const { service } = build({
      ...stubs,
      products: {
        ...stubs.products,
        findByShopAndId: vi.fn(async () =>
          product({ variants: [variant({ isActive: false })] }),
        ),
      },
    });

    await expect(service.duplicateProduct('u1', 'p1')).rejects.toMatchObject({
      code: 'NO_ACTIVE_VARIANTS',
      httpStatus: 422,
    });
  });

  it('незавершённый файл медиа — 422 MEDIA_NOT_READY', async () => {
    const stubs = duplicateStubs();
    const { service } = build({
      ...stubs,
      media: { getPublicUrls: vi.fn(async () => new Map()) },
    });

    await expect(service.duplicateProduct('u1', 'p1')).rejects.toMatchObject({
      code: 'MEDIA_NOT_READY',
      httpStatus: 422,
    });
  });
});


describe('SellerCatalogService.scheduleProduct', () => {
  const inFuture = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

  it('ставит дату черновику и отдаёт товар с расписанием', async () => {
    const { service, products } = build();

    await service.scheduleProduct('u1', 'p1', { publishAt: inFuture(3) });

    expect(products.setScheduledPublishAt).toHaveBeenCalledTimes(1);
    const args = callArgs<[string, string, Date | null]>(products.setScheduledPublishAt, 0);
    expect(args?.[0]).toBe('shop-1');
    expect(args?.[1]).toBe('p1');
    expect(args?.[2]).toBeInstanceOf(Date);
  });

  it('прошлое и дальше 90 дней — 422', async () => {
    const { service } = build();

    await expect(
      service.scheduleProduct('u1', 'p1', {
        publishAt: new Date(Date.now() - 60_000).toISOString(),
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR', httpStatus: 422 });

    await expect(
      service.scheduleProduct('u1', 'p1', { publishAt: inFuture(91) }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR', httpStatus: 422 });
  });

  it('не черновик — 412, неактивный бренд — 412', async () => {
    const published = build({
      products: { findByShopAndId: vi.fn(async () => product({ status: 'PUBLISHED' })) },
    });
    await expect(
      published.service.scheduleProduct('u1', 'p1', { publishAt: inFuture(3) }),
    ).rejects.toMatchObject({ code: 'INVALID_STATUS_TRANSITION', httpStatus: 412 });

    const suspended = build({ shop: { ...shop, status: 'SUSPENDED' } });
    await expect(
      suspended.service.scheduleProduct('u1', 'p1', { publishAt: inFuture(3) }),
    ).rejects.toMatchObject({ code: 'SHOP_NOT_ACTIVE', httpStatus: 412 });
  });
});

describe('SellerCatalogService.cancelSchedule', () => {
  it('снимает дату и идемпотентен без расписания', async () => {
    const planned = build({
      products: {
        findByShopAndId: vi.fn(async () => product({ scheduledPublishAt: new Date() })),
      },
    });
    await planned.service.cancelSchedule('u1', 'p1');
    expect(planned.products.setScheduledPublishAt).toHaveBeenCalledWith('shop-1', 'p1', null);

    const empty = build();
    await empty.service.cancelSchedule('u1', 'p1');
    expect(empty.products.setScheduledPublishAt).not.toHaveBeenCalled();
  });

  it('чужой товар — 404', async () => {
    const { service } = build({ products: { findByShopAndId: vi.fn(async () => null) } });

    await expect(service.cancelSchedule('u1', 'alien')).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      httpStatus: 404,
    });
  });
});

describe('SellerCatalogService.publishScheduled', () => {
  const due = () =>
    product({
      status: 'DRAFT',
      scheduledPublishAt: new Date('2026-01-01T00:00:00.000Z'),
    });

  it('публикует наступившие черновики активного бренда', async () => {
    const { service, products, projection } = build({
      products: { listScheduledDue: vi.fn(async () => [due()]) },
    });

    const published = await service.publishScheduled(new Date(), 10);

    expect(published).toEqual(['p1']);
    expect(products.publish).toHaveBeenCalledTimes(1);
    expect(projection.apply).toHaveBeenCalledTimes(1);
  });

  it('неактивный бренд и товар без активных вариантов пропускаются', async () => {
    const suspended = build({
      shop: { ...shop, status: 'SUSPENDED' },
      products: { listScheduledDue: vi.fn(async () => [due()]) },
    });
    expect(await suspended.service.publishScheduled(new Date(), 10)).toEqual([]);
    expect(suspended.products.publish).not.toHaveBeenCalled();

    const inactive = build({
      products: {
        listScheduledDue: vi.fn(async () => [
          product({
            status: 'DRAFT',
            variants: [variant({ isActive: false })],
          }),
        ]),
      },
    });
    expect(await inactive.service.publishScheduled(new Date(), 10)).toEqual([]);
    expect(inactive.products.publish).not.toHaveBeenCalled();
  });

  it('пустая очередь не публикует', async () => {
    const { service, products } = build();

    expect(await service.publishScheduled(new Date(), 10)).toEqual([]);
    expect(products.listScheduledDue).toHaveBeenCalledTimes(1);
    expect(products.publish).not.toHaveBeenCalled();
  });
});

describe('SellerCatalogService.attributes', () => {
  const materialDefinition = attributeDefinition({
    id: 'd-mat',
    code: 'material',
    type: 'MULTISELECT',
    isRequired: true,
  });

  it('создание сохраняет значения по словарю и возвращает их в форме API', async () => {
    const joined = joinedRow({ code: 'material', type: 'MULTISELECT', optionId: 'o-hlopok', optionSlug: 'hlopok' });
    const { service, products } = build({
      taxonomy: {
        listDefinitions: vi.fn(async () => [materialDefinition]),
        findJoinedRows: vi.fn(async (ids: readonly string[]) => new Map(ids.map((id) => [id, [joined]]))),
      },
    });

    const result = await service.createProduct('u1', {
      ...createBody,
      attributes: { material: ['hlopok'] },
    });

    expect(products.create).toHaveBeenCalledWith(
      expect.objectContaining({
        attributes: [expect.objectContaining({ definitionId: 'd-mat', optionId: 'o-hlopok' })],
      }),
    );
    expect(result.attributes).toEqual({ material: ['hlopok'] });
  });

  it('неизвестный код или неверное значение — 422 без создания товара', async () => {
    const { service, products } = build({
      taxonomy: { listDefinitions: vi.fn(async () => [materialDefinition]) },
    });

    await expect(
      service.createProduct('u1', { ...createBody, attributes: { cvet: 'belyj' } }),
    ).rejects.toMatchObject({ code: 'ATTRIBUTE_DEFINITION_NOT_FOUND', httpStatus: 422 });
    await expect(
      service.createProduct('u1', { ...createBody, attributes: { material: ['shelk'] } }),
    ).rejects.toMatchObject({ code: 'ATTRIBUTE_VALUE_INVALID', httpStatus: 422 });
    expect(products.create).not.toHaveBeenCalled();
  });

  it('черновик без обязательных характеристик сохраняется, но не публикуется', async () => {
    const { service, products } = build({
      taxonomy: { listDefinitions: vi.fn(async () => [materialDefinition]) },
    });

    await expect(service.createProduct('u1', createBody)).resolves.toMatchObject({ attributes: {} });
    await expect(service.publishProduct('u1', 'p1')).rejects.toMatchObject({
      code: 'ATTRIBUTE_REQUIRED',
      httpStatus: 422,
      meta: { missing: ['material'] },
    });
    expect(products.publish).not.toHaveBeenCalled();
  });

  it('публикация проходит, когда обязательные значения заполнены', async () => {
    const { service, products } = build({
      taxonomy: {
        listDefinitions: vi.fn(async () => [materialDefinition]),
        findValueRows: vi.fn(async () => [
          attributeRow({ definitionId: 'd-mat', optionId: 'o-hlopok' }),
        ]),
      },
    });

    await service.publishProduct('u1', 'p1');

    expect(products.publish).toHaveBeenCalled();
  });

  it('PATCH с attributes заменяет набор, без поля — не трогает значения', async () => {
    const { service, products } = build({
      taxonomy: { listDefinitions: vi.fn(async () => [materialDefinition]) },
    });

    await service.updateProduct('u1', 'p1', { attributes: { material: ['hlopok'] } });
    expect(products.update).toHaveBeenCalledWith(
      'shop-1',
      'p1',
      expect.objectContaining({
        attributes: [expect.objectContaining({ definitionId: 'd-mat', optionId: 'o-hlopok' })],
      }),
      expect.anything(),
    );

    await service.updateProduct('u1', 'p1', { title: 'Новое имя' });
    const second = callArgs<[string, string, Record<string, unknown>, unknown]>(products.update, 1);
    expect(second?.[2]).not.toHaveProperty('attributes');
  });

  it('смена категории с несовместимыми значениями без attributes — 422', async () => {
    const nextCategory = categoryFixture({
      id: 'cat-2',
      slug: 'odezhda',
      path: '/odezhda/',
      depth: 0,
    });
    const { service, products } = build({
      categories: {
        findById: vi.fn(async (id: string) =>
          id === 'cat-2' ? nextCategory : categoryFixture(),
        ),
      },
      taxonomy: {
        findValueRows: vi.fn(async () => [attributeRow({ definitionId: 'd-mat', optionId: 'o-hlopok' })]),
        listDefinitions: vi.fn(async () => [materialDefinition]),
      },
    });

    await expect(service.updateProduct('u1', 'p1', { categoryId: 'cat-2' })).rejects.toMatchObject({
      code: 'ATTRIBUTE_VALUE_INVALID',
      httpStatus: 422,
      meta: { code: 'material', reason: 'CATEGORY_CHANGED' },
    });
    expect(products.update).not.toHaveBeenCalled();
  });

  it('копия наследует значения характеристик', async () => {
    const rows = [attributeRow({ definitionId: 'd-mat', optionId: 'o-hlopok' })];
    const { service, products } = build({
      taxonomy: { findValueRows: vi.fn(async () => rows) },
    });

    await service.duplicateProduct('u1', 'p1');

    expect(products.create).toHaveBeenCalledWith(expect.objectContaining({ attributes: rows }));
  });

  it('отложенная публикация ждёт заполнения обязательных характеристик', async () => {
    const { service, products } = build({
      products: {
        listScheduledDue: vi.fn(async () => [product({ scheduledPublishAt: NOW })]),
      },
      taxonomy: { listDefinitions: vi.fn(async () => [materialDefinition]) },
    });

    expect(await service.publishScheduled(NOW, 10)).toEqual([]);
    expect(products.publish).not.toHaveBeenCalled();
  });
});

function categoryFixture(overrides: Partial<Category> = {}): Category {
  return {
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
    ...overrides,
  };
}

function attributeDefinition(
  overrides: Partial<TaxonomyDefinitionRecord> &
    Pick<TaxonomyDefinitionRecord, 'id' | 'code' | 'type'>,
): TaxonomyDefinitionRecord {
  return {
    categoryId: 'cat-1',
    categoryPath: '/dom-i-interer/tekstil/pledy/',
    includeDescendants: true,
    name: 'Материал',
    help: null,
    unit: null,
    isRequired: false,
    isFilterable: false,
    isActive: true,
    position: 0,
    options: [
      {
        id: 'o-hlopok',
        definitionId: overrides.id,
        value: 'Хлопок',
        slug: 'hlopok',
        synonyms: [],
        position: 0,
        isActive: true,
      },
    ],
    ...overrides,
  };
}

function attributeRow(
  overrides: Partial<ProductAttributeRow> & Pick<ProductAttributeRow, 'definitionId'>,
): ProductAttributeRow {
  return {
    optionId: null,
    valueText: null,
    valueNumber: null,
    valueBool: null,
    valueLength: null,
    valueWidth: null,
    valueHeight: null,
    ...overrides,
  };
}

function joinedRow(
  overrides: Partial<JoinedAttributeRow> & Pick<JoinedAttributeRow, 'code' | 'type'>,
): JoinedAttributeRow {
  return {
    definitionId: `d-${overrides.code}`,
    optionId: null,
    optionSlug: null,
    valueText: null,
    valueNumber: null,
    valueBool: null,
    valueLength: null,
    valueWidth: null,
    valueHeight: null,
    ...overrides,
  };
}


describe('SellerCatalogService · удаление черновика (этап 2.5)', () => {
  it('черновик без заказов удаляется, проекция и файлы освобождаются', async () => {
    const { service, products, projection, media } = build();

    await service.deleteProduct('u1', 'p1');

    expect(products.delete).toHaveBeenCalledWith('shop-1', 'p1', expect.anything());
    expect(projection.remove).toHaveBeenCalledWith('p1');
    expect(media.detachProductMedia).toHaveBeenCalledWith('p1');
  });

  it('опубликованный и архивный товар не удаляются — 412', async () => {
    const published = build({ products: { findByShopAndId: vi.fn(async () => product({ status: 'PUBLISHED' })) } });
    await expect(published.service.deleteProduct('u1', 'p1')).rejects.toMatchObject({
      code: 'INVALID_STATUS_TRANSITION',
      httpStatus: 412,
    });
    expect(published.products.delete).not.toHaveBeenCalled();

    const archived = build({ products: { findByShopAndId: vi.fn(async () => product({ status: 'ARCHIVED' })) } });
    await expect(archived.service.deleteProduct('u1', 'p1')).rejects.toMatchObject({
      code: 'INVALID_STATUS_TRANSITION',
      httpStatus: 412,
    });
  });

  it('черновик с заказами — 409 PRODUCT_HAS_ORDERS', async () => {
    const { service, products } = build({ orders: { hasOrders: vi.fn(async () => true) } });

    await expect(service.deleteProduct('u1', 'p1')).rejects.toMatchObject({
      code: 'PRODUCT_HAS_ORDERS',
      httpStatus: 409,
    });
    expect(products.delete).not.toHaveBeenCalled();
  });

  it('чужой или несуществующий товар — 404', async () => {
    const { service } = build({ products: { findByShopAndId: vi.fn(async () => null) } });

    await expect(service.deleteProduct('u1', 'alien')).rejects.toMatchObject({
      code: 'PRODUCT_NOT_FOUND',
      httpStatus: 404,
    });
  });

  it('ошибка очистки поиска не отменяет удаление', async () => {
    const { service, media, projection } = build();
    projection.remove.mockRejectedValueOnce(new Error('search down'));

    await expect(service.deleteProduct('u1', 'p1')).resolves.toBeUndefined();
    expect(media.detachProductMedia).toHaveBeenCalledWith('p1');
  });
});


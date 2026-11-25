import { describe, expect, it, vi } from 'vitest';
import { UnitOfWork } from '../../../shared/kernel/persistence/unit-of-work.js';
import type { MediaService } from '../../media/index.js';
import type { EmbeddingQueue, SearchProjection } from '../../search/index.js';
import type { Shop, ShopsService } from '../../shops/index.js';
import type { CategoryRepository } from '../domain/category.repository.js';
import type { ProductVariant, ProductWithVariants } from '../domain/product.entity.js';
import type { ProductRepository } from '../domain/product.repository.js';
import type { StockRepository } from '../domain/stock.repository.js';
import { SellerCatalogService } from './seller-catalog.service.js';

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
  status: 'ACTIVE',
  isHidden: false,
  shippingPriceMinor: 0,
  pickupAvailable: true,
  createdAt: NOW,
  updatedAt: NOW,
};

function variant(overrides: Partial<ProductVariant> = {}): ProductVariant {
  return {
    id: 'v1',
    productId: 'p1',
    title: 'Серый 130x170',
    attributes: {},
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
    status: 'DRAFT',
    isHidden: false,
    publishedAt: null,
    priceFromMinor: 450_000,
    leadTimeDays: null,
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
  stock?: Partial<StockRepository>;
  media?: Partial<MediaService>;
  shop?: Shop;
}

function build(stubs: Stubs = {}) {
  const products = {
    listByShop: vi.fn(async () => [product()]),
    create: vi.fn(async () => product()),
    update: vi.fn(async () => product()),
    findByShopAndId: vi.fn(async () => product()),
    publish: vi.fn(async () => product({ status: 'PUBLISHED', publishedAt: NOW })),
    syncVariants: vi.fn(async () => [variant()]),
    setPriceFrom: vi.fn(async () => undefined),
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
  const stock = { adjustStock: vi.fn(async () => variant({ stockQty: 5 })), ...stubs.stock };
  const shops = { getMyShop: vi.fn(async () => stubs.shop ?? shop) };
  const media = {
    assertAttachable: vi.fn(async () => undefined),
    getPublicUrls: vi.fn(async () => new Map<string, string>()),
    ...stubs.media,
  };
  const uow = {
    run: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => callback({})),
  };
  const embeddings = { enqueue: vi.fn(async () => undefined) };
  const projection = { refresh: vi.fn(async () => undefined) };

  const service = new SellerCatalogService(
    products as unknown as ProductRepository,
    categories as unknown as CategoryRepository,
    stock as unknown as StockRepository,
    shops as unknown as ShopsService,
    media as unknown as MediaService,
    uow as unknown as UnitOfWork,
    embeddings as unknown as EmbeddingQueue,
    projection as unknown as SearchProjection,
  );

  return { service, products, categories, stock, shops, media, uow, embeddings, projection };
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
    { title: 'Бежевый', priceMinor: 520_000, stockQty: 2, attributes: {} },
    { title: 'Серый', priceMinor: 450_000, stockQty: 3, attributes: {} },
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
          async () => new Map([['m1', 'https://cdn.example.com/m1/full.webp']]),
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
        position: 0,
        isCover: true,
        alt: null,
      },
      {
        mediaId: null,
        externalUrl: 'https://example.com/photo.png',
        url: 'https://example.com/photo.png',
        position: 1,
        isCover: false,
        alt: null,
      },
    ]);
    expect(media.assertAttachable).toHaveBeenCalledWith('u1', ['m1']);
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
    const { service, products, embeddings, projection } = build({
      products: { syncVariants: vi.fn(async () => [variant({ priceMinor: 500_000 })]) },
    });

    await service.updateProduct('u1', 'p1', {
      variants: [{ id: 'v1', title: 'Серый 130x170', priceMinor: 500_000, attributes: {} }],
    });

    expect(products.setPriceFrom).toHaveBeenCalledWith('p1', 500_000, expect.anything());
    expect(embeddings.enqueue).not.toHaveBeenCalled();
    expect(projection.refresh).toHaveBeenCalledWith('p1', expect.anything());
  });

  it('правка названия варианта ставит задачу пересчёта', async () => {
    const { service, embeddings } = build();

    await service.updateProduct('u1', 'p1', {
      variants: [{ id: 'v1', title: 'Серый XL', priceMinor: 450_000, attributes: {} }],
    });

    expect(embeddings.enqueue).toHaveBeenCalledWith('p1', expect.anything());
  });

  it('правка остатка через варианты идёт через StockRepository в той же транзакции', async () => {
    const { service, stock, embeddings } = build();

    await service.updateProduct('u1', 'p1', {
      variants: [{ id: 'v1', title: 'Серый 130x170', priceMinor: 450_000, stockQty: 7, attributes: {} }],
    });

    expect(stock.adjustStock).toHaveBeenCalledWith(
      'v1',
      { stockQty: 7, note: 'Правка товара' },
      expect.anything(),
    );
    expect(embeddings.enqueue).not.toHaveBeenCalled();
  });

  it('публикация ставит задачу и обновляет проекцию в транзакции', async () => {
    const { service, embeddings, projection } = build();

    await service.publishProduct('u1', 'p1');

    expect(embeddings.enqueue).toHaveBeenCalledWith('p1', expect.anything());
    expect(projection.refresh).toHaveBeenCalledWith('p1', expect.anything());
  });

  it('изменение остатка обновляет проекцию без задачи пересчёта', async () => {
    const { service, embeddings, projection } = build();

    await service.adjustStock('u1', 'p1', 'v1', { stockQty: 0 });

    expect(projection.refresh).toHaveBeenCalledWith('p1', expect.anything());
    expect(embeddings.enqueue).not.toHaveBeenCalled();
  });

  it('отклоняет правку без активных вариантов', async () => {
    const { service } = build({
      products: { syncVariants: vi.fn(async () => []) },
    });

    await expect(
      service.updateProduct('u1', 'p1', {
        variants: [{ title: 'Новый', priceMinor: 100_000, attributes: {} }],
      }),
    ).rejects.toMatchObject({ code: 'NO_ACTIVE_VARIANTS', httpStatus: 422 });
  });
});

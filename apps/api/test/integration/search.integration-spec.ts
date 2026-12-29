import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { EmbeddingProvider, SearchRepository } from '../../src/modules/search/index.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { FakeEmbeddingProvider } from '../support/fake-embedding-provider.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const parentSlug = `e2e-search-${runId}`;
const childSlug = `e2e-search-child-${runId}`;
const otherSlug = `e2e-search-other-${runId}`;

const DIMENSIONS = 1024;
const vectorA = basis(1, 0, 0);
const vectorB = basis(0.8, 0.6, 0);
const vectorC = basis(0, 1, 0);
const vectorD = basis(0.6, 0.8, 0);

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let provider: FakeEmbeddingProvider;

let shop1Id = '';
let shop2Id = '';
let hiddenShopId = '';
let parentCategoryId = '';
let childCategoryId = '';
let otherCategoryId = '';

const productIds: string[] = [];
const ids: Record<string, string> = {};

function basis(a: number, b: number, c: number): number[] {
  const vector = Array.from({ length: DIMENSIONS }, () => 0);
  vector[0] = a;
  vector[1] = b;
  vector[2] = c;
  return vector;
}

async function createShop(slug: string, hidden = false): Promise<string> {
  const shop = await prisma.shop.create({
    data: {
      ownerUserId: `owner-${slug}`,
      slug,
      name: `Мастерская ${slug}`,
      status: 'ACTIVE',
      isHidden: hidden,
    },
  });
  return shop.id;
}

async function createProduct(input: {
  key: string;
  shopId: string;
  categoryId: string;
  slug: string;
  title: string;
  description: string;
  priceFromMinor: number;
}): Promise<string> {
  const product = await prisma.product.create({
    data: {
      shopId: input.shopId,
      categoryId: input.categoryId,
      slug: input.slug,
      title: input.title,
      description: input.description,
      materials: ['шерсть'],
      tags: ['уют'],
      imageUrls: [`https://media.test/${input.slug}.webp`],
      status: 'PUBLISHED',
      publishedAt: new Date('2026-01-01T00:00:00.000Z'),
      priceFromMinor: input.priceFromMinor,
    },
  });
  productIds.push(product.id);
  ids[input.key] = product.id;
  return product.id;
}

async function saveSearchDoc(input: {
  productId: string;
  document: string;
  priceFromMinor: number;
  inStock: boolean;
  shopId: string;
  published?: boolean;
  hidden?: boolean;
  /** Нет вектора — документ считается необработанным воркером. */
  vector?: number[];
}): Promise<void> {
  const product = await prisma.product.findUniqueOrThrow({
    where: { id: input.productId },
    select: { slug: true },
  });
  await prisma.productSearchDoc.create({
    data: {
      productId: input.productId,
      shopId: input.shopId,
      categoryPath: `/${parentSlug}/`,
      title: input.document.split('.')[0] ?? '',
      slug: product.slug,
      imageCardUrls: [`https://media.test/${product.slug}-card.webp`],
      imageThumbUrls: [`https://media.test/${product.slug}-thumb.webp`],
      document: input.document,
      priceFromMinor: input.priceFromMinor,
      inStock: input.inStock,
      isPublished: input.published ?? true,
      isHidden: input.hidden ?? false,
      sourceHash: `hash-${input.productId}`,
      publishedAt: new Date('2026-01-01T00:00:00.000Z'),
    },
  });

  if (!input.vector) {
    return;
  }

  await prisma.$executeRaw`
    INSERT INTO "search"."ProductEmbedding"
      ("productId", "model", "sourceHash", "embedding", "updatedAt")
    VALUES
      (${input.productId}, ${provider.model}, ${`hash-${input.productId}`},
       ${`[${input.vector.join(',')}]`}::vector, now())
  `;
}

function search(query: string) {
  return request(server).get(`/api/search?${query}`);
}

describe('Этап 4: поиск и похожие', () => {
  beforeAll(async () => {
    provider = new FakeEmbeddingProvider(DIMENSIONS);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmbeddingProvider)
      .useValue(provider)
      .compile();

    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const parent = await prisma.category.create({
      data: { slug: parentSlug, name: 'E2E поиск', path: `/${parentSlug}/`, depth: 0 },
    });
    const child = await prisma.category.create({
      data: {
        slug: childSlug,
        name: 'E2E подкатегория',
        path: `/${parentSlug}/${childSlug}/`,
        depth: 1,
        parentId: parent.id,
      },
    });
    const other = await prisma.category.create({
      data: { slug: otherSlug, name: 'E2E другая', path: `/${otherSlug}/`, depth: 0 },
    });
    parentCategoryId = parent.id;
    childCategoryId = child.id;
    otherCategoryId = other.id;
    await prisma.searchCategory.createMany({
      data: [
        { slug: parentSlug, path: `/${parentSlug}/`, name: 'E2E поиск' },
        { slug: childSlug, path: `/${parentSlug}/${childSlug}/`, name: 'E2E подкатегория' },
        { slug: otherSlug, path: `/${otherSlug}/`, name: 'E2E другая' },
      ],
    });

    shop1Id = await createShop(`e2e-search-shop1${suffix}`);
    shop2Id = await createShop(`e2e-search-shop2${suffix}`);
    hiddenShopId = await createShop(`e2e-search-hidden${suffix}`, true);

    // Seed проверяется отдельно: 0.55 подобрано на живых данных (stage4.md).
    const seeded = await prisma.platformSetting.findUnique({
      where: { key: 'similar_threshold' },
    });
    expect(seeded?.value).toBe(0.55);
    // Для детерминированных векторов фиксируем порог явно.
    await prisma.platformSetting.update({
      where: { key: 'similar_threshold' },
      data: { value: 0.75 },
    });

    // A — вектор запроса; B — 0.8; C — 0; D — 0.6, но мастерская скрыта.
    const a = await createProduct({
      key: 'a',
      shopId: shop1Id,
      categoryId: childCategoryId,
      slug: `pled-a${suffix}`,
      title: 'Плед крупной вязки',
      description: 'Тёплый плед из шерсти мериноса',
      priceFromMinor: 100_000,
    });
    await saveSearchDoc({
      productId: a,
      document: 'Плед крупной вязки. Тёплый плед из шерсти мериноса. Материалы: шерсть.',
      priceFromMinor: 100_000,
      inStock: true,
      shopId: shop1Id,
      vector: vectorA,
    });

    const b = await createProduct({
      key: 'b',
      shopId: shop1Id,
      categoryId: childCategoryId,
      slug: `pled-b${suffix}`,
      title: 'Плед из хлопка',
      description: 'Лёгкий плед из хлопка',
      priceFromMinor: 300_000,
    });
    await saveSearchDoc({
      productId: b,
      document: 'Плед из хлопка. Лёгкий плед.',
      priceFromMinor: 300_000,
      inStock: true,
      shopId: shop1Id,
      vector: vectorB,
    });

    const c = await createProduct({
      key: 'c',
      shopId: shop2Id,
      categoryId: childCategoryId,
      slug: `pled-c${suffix}`,
      title: 'Плед дорогой',
      description: 'Плед за девятьсот тысяч',
      priceFromMinor: 900_000,
    });
    await saveSearchDoc({
      productId: c,
      document: 'Плед дорогой. Плед за девятьсот тысяч.',
      priceFromMinor: 900_000,
      inStock: true,
      shopId: shop2Id,
      vector: vectorC,
    });

    const d = await createProduct({
      key: 'd',
      shopId: hiddenShopId,
      categoryId: childCategoryId,
      slug: `pled-d${suffix}`,
      title: 'Плед скрытой мастерской',
      description: 'Плед, который не должен находиться',
      priceFromMinor: 200_000,
    });
    await saveSearchDoc({
      productId: d,
      document: 'Плед скрытой мастерской. Плед.',
      priceFromMinor: 200_000,
      inStock: true,
      shopId: hiddenShopId,
      vector: vectorD,
    });

    const e = await createProduct({
      key: 'e',
      shopId: shop1Id,
      categoryId: childCategoryId,
      slug: `pled-e${suffix}`,
      title: 'Плед под заказ',
      description: 'Плед без остатка',
      priceFromMinor: 150_000,
    });
    await saveSearchDoc({
      productId: e,
      document: 'Плед под заказ. Плед без остатка.',
      priceFromMinor: 150_000,
      inStock: false,
      shopId: shop1Id,
      vector: basis(0, 0, 1),
    });

    const f = await createProduct({
      key: 'f',
      shopId: shop1Id,
      categoryId: otherCategoryId,
      slug: `pled-f${suffix}`,
      title: 'Плед скрытый',
      description: 'Скрытый товар',
      priceFromMinor: 120_000,
    });
    await saveSearchDoc({
      productId: f,
      document: 'Плед скрытый. Плед.',
      priceFromMinor: 120_000,
      inStock: true,
      shopId: shop1Id,
      hidden: true,
      vector: basis(0.9, 0.1, 0),
    });

    const g = await createProduct({
      key: 'g',
      shopId: shop1Id,
      categoryId: childCategoryId,
      slug: `pled-g${suffix}`,
      title: 'Плед черновик',
      description: 'Не опубликован',
      priceFromMinor: 110_000,
    });
    await saveSearchDoc({
      productId: g,
      document: 'Плед черновик. Плед.',
      priceFromMinor: 110_000,
      inStock: true,
      shopId: shop1Id,
      published: false,
      vector: basis(0.95, 0.05, 0),
    });

    // H — 0.6 в активной мастерской: проверяет порог «похожих».
    const h = await createProduct({
      key: 'h',
      shopId: shop1Id,
      categoryId: childCategoryId,
      slug: `pled-h${suffix}`,
      title: 'Плед похожий',
      description: 'Похожий плед',
      priceFromMinor: 250_000,
    });
    await saveSearchDoc({
      productId: h,
      document: 'Плед похожий. Плед.',
      priceFromMinor: 250_000,
      inStock: true,
      shopId: shop1Id,
      vector: vectorD,
    });

    // K — опубликован, но вектора ещё нет: должен находиться по словам из названия.
    const k = await createProduct({
      key: 'k',
      shopId: shop1Id,
      categoryId: childCategoryId,
      slug: `svecha-k${suffix}`,
      title: 'Свеча ручной работы',
      description: 'Воск и фитиль',
      priceFromMinor: 130_000,
    });
    await saveSearchDoc({
      productId: k,
      document: 'Свеча ручной работы. Воск и фитиль.',
      priceFromMinor: 130_000,
      inStock: true,
      shopId: shop1Id,
    });

    // J — та же тема, но вектор уже есть: в текстовую выдачу без вектора не попадает.
    const j = await createProduct({
      key: 'j',
      shopId: hiddenShopId,
      categoryId: childCategoryId,
      slug: `svecha-j${suffix}`,
      title: 'Свеча восковая',
      description: 'Восковая свеча',
      priceFromMinor: 140_000,
    });
    await saveSearchDoc({
      productId: j,
      document: 'Свеча восковая. Воск.',
      priceFromMinor: 140_000,
      inStock: true,
      shopId: hiddenShopId,
      vector: vectorC,
    });
  });

  afterAll(async () => {
    await prisma.productSearchDoc.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productEmbedding.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.shop.deleteMany({ where: { id: { in: [shop1Id, shop2Id, hiddenShopId] } } });
    await prisma.category.deleteMany({
      where: { id: { in: [childCategoryId, parentCategoryId, otherCategoryId] } },
    });
    await prisma.searchCategory.deleteMany({
      where: { slug: { in: [parentSlug, childSlug, otherSlug] } },
    });
    await prisma.platformSetting.update({
      where: { key: 'similar_threshold' },
      data: { value: 0.55 },
    });
    await app.close();
  });

  it('гибрид: порядок по RRF, скрытые и черновики исключены', async () => {
    provider.nextVector = vectorA;

    const response = await search(`q=${encodeURIComponent('плед')}&limit=48`).expect(200);

    expect(response.body.degraded).toBe(false);
    const items = response.body.items as { id: string; score: number; slug: string }[];
    expect(new Set(items.map((item) => item.id))).toEqual(
      new Set([ids.a, ids.b, ids.c, ids.e, ids.h]),
    );
    // Скрытая мастерская, скрытый товар и черновик в выдачу не попадают.
    expect(items.map((item) => item.id)).not.toContain(ids.d);
    expect(items.map((item) => item.id)).not.toContain(ids.f);
    expect(items.map((item) => item.id)).not.toContain(ids.g);
    // RRF-оценка убывает, у первого товара она положительна.
    for (let index = 1; index < items.length; index += 1) {
      expect(items[index - 1]?.score ?? 0).toBeGreaterThanOrEqual(items[index]?.score ?? 0);
    }
    expect(items[0]?.score).toBeGreaterThan(0);
    expect(items[0]?.slug).toContain('pled-');
  });

  it('фильтры категории, цены и наличия работают вместе', async () => {
    provider.nextVector = vectorA;

    const cheap = await search(
      `q=${encodeURIComponent('плед')}&category=${parentSlug}&maxPriceMinor=200000&inStock=true&limit=48`,
    ).expect(200);
    expect(cheap.body.items.map((item: { id: string }) => item.id)).toEqual([ids.a]);

    const inStock = await search(
      `q=${encodeURIComponent('плед')}&category=${childSlug}&inStock=true&limit=48`,
    ).expect(200);
    expect(inStock.body.items.map((item: { id: string }) => item.id)).not.toContain(ids.e);

    const other = await search(
      `q=${encodeURIComponent('плед')}&category=${otherSlug}&limit=48`,
    ).expect(200);
    expect(other.body.items.map((item: { id: string }) => item.id)).not.toContain(ids.a);
  });

  it('новый товар без вектора находится по слову из названия до обработки воркером', async () => {
    provider.nextVector = vectorA;

    const response = await search(`q=${encodeURIComponent('свеча')}&limit=48`).expect(200);

    expect(response.body.degraded).toBe(false);
    expect(response.body.items.map((item: { id: string }) => item.id)).toContain(ids.k);
  });

  it('searchByText с withoutEmbeddingModel отбирает только документы без вектора', async () => {
    const repository = app.get(SearchRepository);
    const filters = { shopIds: [shop1Id, hiddenShopId], inStock: false, limit: 24 };

    const plainOnly = await repository.searchByText({
      ...filters,
      query: 'свеча',
      withoutEmbeddingModel: provider.model,
    });
    expect(plainOnly.map((row) => row.productId)).toEqual([ids.k]);

    const all = await repository.searchByText({ ...filters, query: 'свеча' });
    expect(new Set(all.map((row) => row.productId))).toEqual(new Set([ids.k, ids.j]));
  });

  it('без AI — FTS по словам и degraded: true, скрытые не находятся', async () => {
    provider.nextVector = null;
    provider.failure = new Error('AITUNNEL_DOWN');

    const response = await search(
      `q=${encodeURIComponent('плед')}&category=${parentSlug}&limit=48`,
    ).expect(200);

    expect(response.body.degraded).toBe(true);
    const found = response.body.items.map((item: { id: string }) => item.id) as string[];
    expect(found).toContain(ids.a);
    expect(found).toContain(ids.b);
    expect(found).not.toContain(ids.d);
    expect(found).not.toContain(ids.f);
    expect(found).not.toContain(ids.g);
    expect(response.body.items[0].score).toBeGreaterThan(0);
  });

  it('похожие: сам товар исключён, порог 0.75 отсекает 0.6', async () => {
    const callsBefore = provider.calls.length;

    const response = await request(server).get(`/api/products/${ids.a}/similar`).expect(200);

    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual([ids.b]);
    expect(response.body.items[0].score).toBeCloseTo(0.8, 5);
    expect(response.body.items[0].id).not.toBe(ids.a);
    // Модель не вызывается: вектор берётся из БД.
    expect(provider.calls).toHaveLength(callsBefore);
  });

  it('порог «похожих» читается из PlatformSetting и меняется без релиза', async () => {
    await prisma.platformSetting.update({
      where: { key: 'similar_threshold' },
      data: { value: 0.5 },
    });

    try {
      const response = await request(server)
        .get(`/api/products/${ids.a}/similar?limit=24`)
        .expect(200);
      expect(response.body.items.map((item: { id: string }) => item.id)).toEqual([
        ids.b,
        ids.h,
      ]);
    } finally {
      await prisma.platformSetting.update({
        where: { key: 'similar_threshold' },
        data: { value: 0.75 },
      });
    }
  });

  it('неизвестный товар и категория — 404, пустой q — 400', async () => {
    const noProduct = await request(server)
      .get('/api/products/00000000-0000-7000-8000-000000000000/similar')
      .expect(404);
    expect(noProduct.body.code).toBe('PRODUCT_NOT_FOUND');

    const noCategory = await search('q=плед&category=no-such-category').expect(404);
    expect(noCategory.body.code).toBe('CATEGORY_NOT_FOUND');

    const empty = await request(server).get('/api/search?q=').expect(400);
    expect(empty.body.code).toBe('VALIDATION_ERROR');
  });

  it('скрытая категория исключается из поиска и фильтра категорий', async () => {
    provider.nextVector = vectorA;
    await prisma.searchCategory.update({ where: { slug: parentSlug }, data: { isActive: false } });
    try {
      const response = await search(`q=${encodeURIComponent('плед')}&limit=48`).expect(200);
      expect(response.body.items).toEqual([]);

      const hidden = await search(
        `q=${encodeURIComponent('плед')}&category=${parentSlug}`,
      ).expect(404);
      expect(hidden.body.code).toBe('CATEGORY_NOT_FOUND');
    } finally {
      await prisma.searchCategory.update({
        where: { slug: parentSlug },
        data: { isActive: true },
      });
    }
  });
});




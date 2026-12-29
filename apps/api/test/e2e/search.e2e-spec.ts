import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const categorySlug = `e2e-search-http-${runId}`;
/** Уникальное имя: `suggest` ищет по началу названия, а в БД остаются категории других спек. */
const categoryName = `E2E поиск ${runId}`;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let shopId = '';
let categoryId = '';
let productId = '';

describe('Этап 4: HTTP без ключа AI', () => {
  beforeAll(async () => {
    // Провайдер не подменяется: в тестах AI_* удалены, поэтому AITunnel недоступен.
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: categoryName, path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;
    await prisma.searchCategory.upsert({
      where: { slug: categorySlug },
      create: { slug: categorySlug, path: `/${categorySlug}/`, name: categoryName },
      update: {},
    });

    const shop = await prisma.shop.create({
      data: {
        ownerUserId: `owner-http${suffix}`,
        slug: `e2e-search-http-shop${suffix}`,
        name: 'Мастерская HTTP',
        status: 'ACTIVE',
      },
    });
    shopId = shop.id;

    const product = await prisma.product.create({
      data: {
        shopId,
        categoryId,
        slug: `pled-http${suffix}`,
        title: 'Плед крупной вязки',
        description: 'Тёплый плед из шерсти',
        materials: ['шерсть'],
        tags: [],
        imageUrls: ['https://media.test/pled.webp'],
        status: 'PUBLISHED',
        publishedAt: new Date(),
        priceFromMinor: 450_000,
      },
    });
    productId = product.id;

    await prisma.productSearchDoc.create({
      data: {
        productId,
        shopId,
        categoryPath: `/${categorySlug}/`,
        title: 'Плед крупной вязки',
        slug: `pled-http${suffix}`,
        imageCardUrls: ['https://media.test/pled-card.webp'],
        imageThumbUrls: ['https://media.test/pled-thumb.webp'],
        document: 'Плед крупной вязки. Тёплый плед из шерсти. Материалы: шерсть.',
        priceFromMinor: 450_000,
        inStock: true,
        isPublished: true,
        isHidden: false,
        sourceHash: 'e2e-http',
        publishedAt: new Date(),
      },
    });
  });

  afterAll(async () => {
    await prisma.productSearchDoc.deleteMany({ where: { productId } });
    await prisma.productEmbedding.deleteMany({ where: { productId } });
    await prisma.product.deleteMany({ where: { id: productId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.searchCategory.deleteMany({ where: { slug: categorySlug } });
    await app.close();
  });

  it('поиск без AI отвечает 200, degraded: true и находит товар по словам', async () => {
    const response = await request(server)
      .get(`/api/search?q=${encodeURIComponent('плед')}`)
      .expect(200);

    expect(response.body.degraded).toBe(true);
    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0]).toMatchObject({
      id: productId,
      slug: `pled-http${suffix}`,
      shopName: 'Мастерская HTTP',
    });
    expect(response.body.items[0].score).toBeGreaterThan(0);
  });

  it('пустой запрос — 400, перевёрнутая цена — 422, неизвестная категория — 404', async () => {
    const empty = await request(server).get('/api/search?q=').expect(400);
    expect(empty.body.code).toBe('VALIDATION_ERROR');

    const badPrice = await request(server)
      .get('/api/search?q=плед&minPriceMinor=500&maxPriceMinor=100')
      .expect(422);
    expect(badPrice.body.code).toBe('VALIDATION_ERROR');

    const noCategory = await request(server)
      .get('/api/search?q=плед&category=no-such-category')
      .expect(404);
    expect(noCategory.body.code).toBe('CATEGORY_NOT_FOUND');
  });

  it('meta отдаёт чипы, suggest — подсказки, attr[...] проверяется по словарю', async () => {
    const meta = await request(server)
      .get(`/api/search/meta?q=${encodeURIComponent('плед до 5000')}`)
      .expect(200);
    expect(meta.body.normalized).toBe('плед до 5000');
    expect(meta.body.intent).toBe('PRODUCT');
    expect(meta.body.chips).toEqual([
      {
        kind: 'PRICE',
        code: 'price',
        name: 'Цена',
        values: [{ slug: 'max', value: 'до 5000 ₽' }],
        confidence: 0.9,
      },
    ]);

    const suggest = await request(server)
      .get(`/api/search/suggest?q=${encodeURIComponent(categoryName)}`)
      .expect(200);
    expect(suggest.body.categories).toEqual([{ slug: categorySlug, name: categoryName }]);

    const invalid = await request(server)
      .get(`/api/search?q=${encodeURIComponent('плед')}&attr[nope]=x`)
      .expect(422);
    expect(invalid.body.code).toBe('VALIDATION_ERROR');
  });

  it('похожие без вектора — пустой список, неизвестный товар — 404', async () => {
    const empty = await request(server).get(`/api/products/${productId}/similar`).expect(200);
    expect(empty.body).toEqual({ items: [] });

    const unknown = await request(server)
      .get('/api/products/00000000-0000-7000-8000-000000000000/similar')
      .expect(404);
    expect(unknown.body.code).toBe('PRODUCT_NOT_FOUND');
  });
});

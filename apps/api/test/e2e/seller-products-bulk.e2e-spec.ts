import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { approveShop, registerUser } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const categorySlug = `e2e-bulk-cat${suffix}`;
const shopSlug = `e2e-bulk-shop${suffix}`;
const otherShopSlug = `e2e-bulk-other${suffix}`;
const brandEmail = `e2e-bulk-brand${suffix}@example.com`;
const otherBrandEmail = `e2e-bulk-other-brand${suffix}@example.com`;
const buyerEmail = `e2e-bulk-buyer${suffix}@example.com`;
const missingProductId = '00000000-0000-7000-8000-000000000000';

type Agent = ReturnType<typeof request.agent>;

interface SellerProductBody {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  readonly isHidden: boolean;
  readonly leadTimeDays: number | null;
  readonly publishedAt: string | null;
  readonly imageUrls: readonly string[];
  readonly variants: readonly { readonly id: string; readonly stockQty: number | null }[];
}

interface BulkResultBody {
  readonly updated: readonly string[];
  readonly failed: readonly { readonly productId: string; readonly code: string }[];
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let otherBrand: Agent;
let buyer: Agent;
let categoryId = '';
let shopId = '';
let otherShopId = '';
let vaseId = '';
let candleId = '';
let mugId = '';
let alienId = '';
const accountIds: string[] = [];

describe('Этап 6 «Кабинеты v1»: массовые операции и копирование', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: 'E2E массовые', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;

    brand = request.agent(server);
    otherBrand = request.agent(server);
    buyer = request.agent(server);
    const brandSession = await registerUser(brand, brandEmail);
    const otherSession = await registerUser(otherBrand, otherBrandEmail);
    const buyerSession = await registerUser(buyer, buyerEmail);
    accountIds.push(brandSession.userId, otherSession.userId, buyerSession.userId);

    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская массовых', slug: shopSlug, city: 'Пермь', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id;
    await approveShop(app, shopId);

    const otherShop = await otherBrand
      .post('/api/shops')
      .send({ name: 'Чужая мастерская', slug: otherShopSlug, city: 'Уфа', pickupAvailable: true })
      .expect(201);
    otherShopId = otherShop.body.shop.id;
    await approveShop(app, otherShopId);

    const vase = await brand
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: `e2e-bulk-vase${suffix}`,
        title: 'Ваза',
        description: 'Товар для массовых операций и копирования.',
        materials: ['глина'],
        tags: [],
        imageUrls: [`https://example.com/${runId}-1.webp`, `https://example.com/${runId}-2.webp`],
        variants: [
          { title: 'Белый', priceMinor: 120_000, stockQty: 5 },
          { title: 'Терракота', priceMinor: 130_000, stockQty: 4 },
        ],
      })
      .expect(201);
    vaseId = vase.body.id;
    await brand.post(`/api/seller/products/${vaseId}/publish`).expect(201);

    const candle = await brand
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: `e2e-bulk-candle${suffix}`,
        title: 'Свеча',
        description: 'Черновик для массовой публикации.',
        materials: ['воск'],
        tags: [],
        imageUrls: [`https://example.com/${runId}-3.webp`],
        variants: [{ title: 'Сота', priceMinor: 90_000, stockQty: 2 }],
      })
      .expect(201);
    candleId = candle.body.id;

    const mug = await brand
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: `e2e-bulk-mug${suffix}`,
        title: 'Кружка',
        description: 'Товар под заказ без ограничения остатка.',
        materials: ['керамика'],
        tags: [],
        imageUrls: [`https://example.com/${runId}-4.webp`],
        variants: [{ title: 'Основной', priceMinor: 70_000, stockQty: null }],
      })
      .expect(201);
    mugId = mug.body.id;

    const alien = await otherBrand
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: `e2e-bulk-alien${suffix}`,
        title: 'Чужой товар',
        description: 'Товар другой мастерской для проверки доступа.',
        materials: ['дерево'],
        tags: [],
        imageUrls: [`https://example.com/${runId}-5.webp`],
        variants: [{ title: 'Основной', priceMinor: 60_000, stockQty: 1 }],
      })
      .expect(201);
    alienId = alien.body.id;
  });

  afterAll(async () => {
    for (const shop of [shopId, otherShopId]) {
      const products = await prisma.product.findMany({ where: { shopId: shop }, select: { id: true } });
      const productIds = products.map((item) => item.id);
      await prisma.embeddingJob.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productSearchDoc.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productEmbedding.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.stockMovement.deleteMany({ where: { variant: { productId: { in: productIds } } } });
      await prisma.stockReservation.deleteMany({
        where: { variant: { productId: { in: productIds } } },
      });
      await prisma.productModerationEvent.deleteMany({
        where: { productId: { in: productIds } },
      });
      await prisma.productImage.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productVariant.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.product.deleteMany({ where: { shopId: shop } });
    }
    await prisma.mediaUsage.deleteMany({ where: { ownerId: { in: [vaseId, candleId, mugId] } } });
    await prisma.shopModerationEvent.deleteMany({ where: { shopId: { in: [shopId, otherShopId] } } });
    await prisma.brandApplication.deleteMany({ where: { shopId: { in: [shopId, otherShopId] } } });
    await prisma.shop.deleteMany({ where: { id: { in: [shopId, otherShopId] } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('массовые операции требуют роль SELLER', async () => {
    await request(server)
      .post('/api/seller/products/bulk')
      .send({ productIds: [vaseId], action: 'publish' })
      .expect(401);
    await buyer
      .post('/api/seller/products/bulk')
      .send({ productIds: [vaseId], action: 'publish' })
      .expect(403);
    await buyer.post(`/api/seller/products/${vaseId}/duplicate`).expect(403);
  });

  it('массово скрывает товары и ставит срок изготовления', async () => {
    const response = await brand
      .post('/api/seller/products/bulk')
      .send({ productIds: [vaseId, candleId, vaseId], patch: { isHidden: true, leadTimeDays: 7 } })
      .expect(200);
    const result = response.body as BulkResultBody;
    expect(result.updated.sort()).toEqual([vaseId, candleId].sort());
    expect(result.failed).toEqual([]);

    const list = await brand.get('/api/seller/products').expect(200);
    const byId = new Map((list.body as SellerProductBody[]).map((item) => [item.id, item]));
    expect(byId.get(vaseId)).toMatchObject({ isHidden: true, leadTimeDays: 7 });
    expect(byId.get(candleId)).toMatchObject({ isHidden: true, leadTimeDays: 7 });
  });

  it('массово публикует черновик и архивирует', async () => {
    const published = await brand
      .post('/api/seller/products/bulk')
      .send({ productIds: [candleId], action: 'publish' })
      .expect(200);
    expect((published.body as BulkResultBody).updated).toEqual([candleId]);

    const archived = await brand
      .post('/api/seller/products/bulk')
      .send({ productIds: [candleId], action: 'archive' })
      .expect(200);
    expect((archived.body as BulkResultBody).updated).toEqual([candleId]);

    const list = await brand.get('/api/seller/products').expect(200);
    const candle = (list.body as SellerProductBody[]).find((item) => item.id === candleId);
    expect(candle?.status).toBe('ARCHIVED');
  });

  it('чужие и несуществующие товары попадают в failed, пачка не обрывается', async () => {
    const response = await brand
      .post('/api/seller/products/bulk')
      .send({ productIds: [mugId, alienId, missingProductId], action: 'unpublish' })
      .expect(200);
    const result = response.body as BulkResultBody;

    expect(result.updated).toEqual([mugId]);
    expect(result.failed).toEqual(
      expect.arrayContaining([
        { productId: alienId, code: 'PRODUCT_NOT_FOUND' },
        { productId: missingProductId, code: 'PRODUCT_NOT_FOUND' },
      ]),
    );
  });

  it('валидация пачки: patch или action, пустой patch, срок вне 0–60, лимит 50', async () => {
    await brand
      .post('/api/seller/products/bulk')
      .send({ productIds: [vaseId], patch: { isHidden: false }, action: 'archive' })
      .expect(422);
    await brand
      .post('/api/seller/products/bulk')
      .send({ productIds: [vaseId], patch: {} })
      .expect(422);
    await brand
      .post('/api/seller/products/bulk')
      .send({ productIds: [vaseId], patch: { leadTimeDays: 61 } })
      .expect(422);
    await brand
      .post('/api/seller/products/bulk')
      .send({
        productIds: Array.from({ length: 51 }, () => vaseId),
        action: 'publish',
      })
      .expect(422);
  });

  it('копия товара — черновик без остатка, с новым адресом и той же галереей', async () => {
    const source = await brand.get('/api/seller/products').expect(200);
    const vase = (source.body as SellerProductBody[]).find((item) => item.id === vaseId);
    expect(vase).toBeDefined();

    const response = await brand.post(`/api/seller/products/${vaseId}/duplicate`).expect(201);
    const copy = response.body as SellerProductBody;

    expect(copy.id).not.toBe(vaseId);
    expect(copy.title).toBe('Ваза (копия)');
    expect(copy.status).toBe('DRAFT');
    expect(copy.publishedAt).toBeNull();
    expect(copy.slug).not.toBe(vase?.slug);
    expect(copy.imageUrls).toHaveLength(vase?.imageUrls.length ?? 0);
    expect(copy.variants.map((item) => item.stockQty)).toEqual([0, 0]);
  });

  it('безлимитный остаток копируется как безлимит', async () => {
    const response = await brand.post(`/api/seller/products/${mugId}/duplicate`).expect(201);
    const copy = response.body as SellerProductBody;

    expect(copy.title).toBe('Кружка (копия)');
    expect(copy.variants.map((item) => item.stockQty)).toEqual([null]);
  });

  it('копирование чужого или несуществующего товара — 404 PRODUCT_NOT_FOUND', async () => {
    await brand.post(`/api/seller/products/${alienId}/duplicate`).expect(404);
    await brand.post(`/api/seller/products/${missingProductId}/duplicate`).expect(404);
  });
});


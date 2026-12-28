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
const categorySlug = `e2e-card-cat${suffix}`;
const shopSlug = `e2e-card-shop${suffix}`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let shopId = '';
let categoryId = '';
const accountIds: string[] = [];
const productIds: string[] = [];

async function createProduct(
  slug: string,
  overrides: Record<string, unknown> = {},
): Promise<{ readonly id: string; readonly slug: string }> {
  const response = await brand
    .post('/api/seller/products')
    .send({
      categoryId,
      slug,
      title: `Товар карточки ${slug}`,
      description: 'Описание товара для проверки адреса карточки по id.',
      materials: ['глина'],
      tags: [],
      imageUrls: [],
      variants: [{ title: 'Основной', priceMinor: 150_000, stockQty: 1 }],
      ...overrides,
    })
    .expect(201);
  productIds.push(response.body.id as string);
  return response.body as { readonly id: string; readonly slug: string };
}

/** Тело карточки без дат расчётной доставки: они зависят от момента запроса. */
function withoutDeliveryEstimate(body: Record<string, unknown>): Record<string, unknown> {
  const delivery = body.delivery as Record<string, unknown>;
  return { ...body, delivery: { ...delivery, estimate: 'per-request' } };
}

describe('Этап 4.1: карточка товара по id для адреса /p/{slug}-{id}', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: 'E2E карточка', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;

    brand = request.agent(server);
    const session = await registerUser(brand, `e2e-card-brand${suffix}@example.com`);
    accountIds.push(session.userId);
    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская карточки', slug: shopSlug, city: 'Тверь', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id as string;
    await approveShop(app, shopId);
  });

  afterAll(async () => {
    await prisma.embeddingJob.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productSearchDoc.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productEmbedding.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.stockMovement.deleteMany({ where: { variant: { productId: { in: productIds } } } });
    await prisma.stockReservation.deleteMany({
      where: { variant: { productId: { in: productIds } } },
    });
    await prisma.productModerationEvent.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productVariant.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { shopId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('опубликованный товар отдаётся по id тем же ответом, что и по slug бренда', async () => {
    const product = await createProduct('pled-id');
    await brand.post(`/api/seller/products/${product.id}/publish`).expect(201);

    const byId = await request(server).get(`/api/products/${product.id}`).expect(200);
    const bySlug = await request(server)
      .get(`/api/shops/${shopSlug}/products/${product.slug}`)
      .expect(200);

    expect(byId.body).toMatchObject({
      id: product.id,
      slug: product.slug,
      title: 'Товар карточки pled-id',
      shop: { slug: shopSlug, name: 'Мастерская карточки', acceptingOrders: true },
      category: { slug: categorySlug, name: 'E2E карточка' },
    });
    expect(byId.body.variants).toHaveLength(1);
    expect(byId.body.availability.canBuyNow).toBe(true);
    // Расчётная доставка считается от «сейчас»: даты двух запросов могут отличаться на мс.
    expect(withoutDeliveryEstimate(byId.body)).toEqual(withoutDeliveryEstimate(bySlug.body));
  });

  it('карточка отдаёт доставку, возврат, продавца и пометку о налогах (этап 4.3)', async () => {
    const product = await createProduct('delivery-id');
    await brand.post(`/api/seller/products/${product.id}/publish`).expect(201);

    const response = await request(server).get(`/api/products/${product.id}`).expect(200);

    expect(response.body.delivery).toMatchObject({
      shippingPriceMinor: 0,
      pickupAvailable: true,
      estimate: {
        minDate: expect.any(String),
        maxDate: expect.any(String),
        minDays: expect.any(Number),
        maxDays: expect.any(Number),
      },
    });
    expect(response.body.delivery.estimate.maxDays).toBeGreaterThanOrEqual(
      response.body.delivery.estimate.minDays,
    );
    expect(response.body.returns).toEqual({ policy: null });
    expect(response.body.brand).toEqual({ verified: false, country: null, seller: null });
    expect(response.body.taxNote).toBe('НДС включён в цену');
    expect(response.body.shop.productionInfo).toBeNull();
  });

  it('проверенный бренд: юрлицо, страна и значок проверки (PDP-02, BRD-12)', async () => {
    const product = await createProduct('verified-id');
    await brand.post(`/api/seller/products/${product.id}/publish`).expect(201);
    await prisma.brandApplication.create({
      data: {
        shopId,
        stage: 'APPROVED',
        brandName: 'Мастерская карточки',
        submittedPayload: {
          brand: { country: 'Россия' },
          legal: { entityType: 'IP', registrationData: 'ИНН 770000000000', country: 'Россия' },
        },
        submittedAt: new Date(),
        decisionAt: new Date(),
      },
    });
    await prisma.verificationCase.create({
      data: { shopId, status: 'VERIFIED', provider: 'fake' },
    });

    try {
      const response = await request(server).get(`/api/products/${product.id}`).expect(200);
      expect(response.body.brand).toEqual({
        verified: true,
        country: 'Россия',
        seller: { entityType: 'IP', registrationData: 'ИНН 770000000000', country: 'Россия' },
      });
    } finally {
      await prisma.verificationCase.deleteMany({ where: { shopId } });
      await prisma.brandApplication.deleteMany({ where: { shopId } });
    }
  });

  it('отпуск бренда сдвигает расчётную доставку (PDP-06)', async () => {
    const product = await createProduct('vacation-id');
    await brand.post(`/api/seller/products/${product.id}/publish`).expect(201);
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    await prisma.shop.update({
      where: { id: shopId },
      data: {
        status: 'ON_VACATION',
        vacationFrom: new Date(now - day),
        vacationTo: new Date(now + 5 * day),
        vacationMode: 'EXTEND_LEAD_TIME',
      },
    });

    try {
      const response = await request(server).get(`/api/products/${product.id}`).expect(200);
      // Отправка начнётся после окна отпуска: 5 дней отпуска + обработка 1 + транзит 3.
      expect(response.body.delivery.estimate.minDays).toBeGreaterThanOrEqual(9);
      expect(response.body.shop.vacation).toMatchObject({ state: 'ACTIVE', mode: 'EXTEND_LEAD_TIME' });
    } finally {
      await prisma.shop.update({
        where: { id: shopId },
        data: {
          status: 'ACTIVE',
          vacationFrom: null,
          vacationTo: null,
          vacationMode: null,
        },
      });
    }
  });

  it('недоступный товар — 410 PRODUCT_GONE с причиной и брендом', async () => {
    const draft = await createProduct('draft-id');

    const response = await request(server).get(`/api/products/${draft.id}`).expect(410);

    expect(response.body).toMatchObject({
      code: 'PRODUCT_GONE',
      details: {
        productId: draft.id,
        reason: 'UNAVAILABLE',
        shop: { slug: shopSlug, name: 'Мастерская карточки' },
      },
    });
  });

  it('неизвестный id — 404 PRODUCT_NOT_FOUND', async () => {
    const response = await request(server)
      .get('/api/products/00000000-0000-4000-8000-000000000000')
      .expect(404);

    expect(response.body.code).toBe('PRODUCT_NOT_FOUND');
  });

  it('приостановленный бренд — 410 SHOP_SUSPENDED (публичное состояние SYS-10)', async () => {
    const product = await createProduct('suspended-id');
    await brand.post(`/api/seller/products/${product.id}/publish`).expect(201);
    await prisma.shop.update({ where: { id: shopId }, data: { status: 'SUSPENDED' } });

    try {
      const response = await request(server).get(`/api/products/${product.id}`).expect(410);
      expect(response.body).toMatchObject({
        code: 'SHOP_SUSPENDED',
        details: { shopId, slug: shopSlug, name: 'Мастерская карточки' },
      });
    } finally {
      await prisma.shop.update({ where: { id: shopId }, data: { status: 'ACTIVE' } });
    }
  });
});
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

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;

let seller1: Agent;
let seller2: Agent;
const shop1 = { id: '', slug: `e2e-var-shop1${suffix}` };
const shop2 = { id: '', slug: `e2e-var-shop2${suffix}` };
let categoryId = '';
const accountIds: string[] = [];
const shopIds: string[] = [];
const productIds: string[] = [];

function productBody(slug: string, variants: unknown[]) {
  return {
    categoryId,
    slug,
    title: `Товар ${slug}`,
    description: 'Товар с вариантами по осям для e2e проверки',
    materials: ['шерсть'],
    tags: [],
    imageUrls: [],
    variants,
  };
}

async function loginSeller(agent: Agent, email: string, slug: string): Promise<string> {
  const session = await registerUser(agent, email);
  const shop = await agent.post('/api/shops').send({ name: `Мастерская ${slug}`, slug }).expect(201);
  await approveShop(app, shop.body.shop.id);

  accountIds.push(session.userId);
  shopIds.push(shop.body.shop.id);
  return shop.body.shop.id as string;
}

describe('Этап 2.4: варианты по осям, SKU и фото варианта', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: {
        slug: `e2e-var-cat${suffix}`,
        name: 'E2E категория вариантов',
        path: `/e2e-var-cat${suffix}/`,
        depth: 0,
        position: 0,
      },
    });
    categoryId = category.id;

    seller1 = request.agent(server);
    seller2 = request.agent(server);
    shop1.id = await loginSeller(seller1, `e2e-var-seller1${suffix}@example.com`, shop1.slug);
    shop2.id = await loginSeller(seller2, `e2e-var-seller2${suffix}@example.com`, shop2.slug);
  });

  afterAll(async () => {
    await prisma.embeddingJob.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productSearchDoc.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productEmbedding.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.stockMovement.deleteMany({ where: { variant: { productId: { in: productIds } } } });
    await prisma.stockReservation.deleteMany({ where: { variant: { productId: { in: productIds } } } });
    await prisma.productVariant.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { shopId: { in: shopIds } } });
    await prisma.shop.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('создаёт товар с двумя осями, SKU и без фото варианта', async () => {
    const response = await seller1
      .post('/api/seller/products')
      .send(
        productBody('variant-axes', [
          {
            title: 'Белый S',
            priceMinor: 450_000,
            stockQty: 2,
            axisValues: { Цвет: 'Белый', Размер: 'S' },
            sku: 'SKU-A1',
          },
          {
            title: 'Белый M',
            priceMinor: 450_000,
            stockQty: 1,
            axisValues: { Цвет: 'Белый', Размер: 'M' },
            sku: 'SKU-A2',
          },
          {
            title: 'Чёрный S',
            priceMinor: 470_000,
            stockQty: 3,
            axisValues: { Цвет: 'Чёрный', Размер: 'S' },
            sku: 'SKU-A3',
          },
          {
            title: 'Чёрный M',
            priceMinor: 470_000,
            stockQty: 0,
            axisValues: { Цвет: 'Чёрный', Размер: 'M' },
            sku: 'SKU-A4',
          },
        ]),
      )
      .expect(201);

    productIds.push(response.body.id);
    expect(response.body.variants).toHaveLength(4);
    expect(response.body.variants[0]).toMatchObject({
      axisValues: { Цвет: 'Белый', Размер: 'S' },
      sku: 'SKU-A1',
      imageMediaId: null,
      imageUrl: null,
    });
  });

  it('повтор комбинации осей — 422 VARIANT_CONFLICT', async () => {
    const response = await seller1
      .post('/api/seller/products')
      .send(
        productBody('variant-dup', [
          {
            title: 'Белый S',
            priceMinor: 450_000,
            stockQty: 1,
            axisValues: { Цвет: 'Белый', Размер: 'S' },
          },
          {
            title: 'Белый S (2)',
            priceMinor: 450_000,
            stockQty: 1,
            axisValues: { Размер: 'S', Цвет: 'Белый' },
          },
        ]),
      )
      .expect(422);

    expect(response.body.code).toBe('VARIANT_CONFLICT');
  });

  it('четыре оси — 422 VALIDATION_ERROR', async () => {
    const response = await seller1
      .post('/api/seller/products')
      .send(
        productBody('variant-axes4', [
          {
            title: 'Всё сразу',
            priceMinor: 450_000,
            stockQty: 1,
            axisValues: { a: '1', b: '2', c: '3', d: '4' },
          },
        ]),
      )
      .expect(422);

    expect(response.body.code).toBe('VALIDATION_ERROR');
  });

  it('разный набор осей у вариантов — 422 VARIANT_CONFLICT', async () => {
    const response = await seller1
      .post('/api/seller/products')
      .send(
        productBody('variant-mixed', [
          { title: 'С осями', priceMinor: 450_000, stockQty: 1, axisValues: { Цвет: 'Белый' } },
          { title: 'Без осей', priceMinor: 450_000, stockQty: 1 },
        ]),
      )
      .expect(422);

    expect(response.body.code).toBe('VARIANT_CONFLICT');
  });

  it('SKU уникален в бренде: дубль — 409 VARIANT_SKU_TAKEN, у другого бренда свободен', async () => {
    const duplicate = await seller1
      .post('/api/seller/products')
      .send(
        productBody('variant-sku-dup', [
          { title: 'Тот же SKU', priceMinor: 450_000, stockQty: 1, sku: 'SKU-A1' },
        ]),
      )
      .expect(409);
    expect(duplicate.body.code).toBe('VARIANT_SKU_TAKEN');

    const otherShop = await seller2
      .post('/api/seller/products')
      .send(
        productBody('variant-sku-other', [
          { title: 'Тот же SKU', priceMinor: 450_000, stockQty: 1, sku: 'SKU-A1' },
        ]),
      )
      .expect(201);
    productIds.push(otherShop.body.id);
  });

  it('фото варианта не из галереи — 422 VARIANT_IMAGE_INVALID', async () => {
    const created = await seller1
      .post('/api/seller/products')
      .send(
        productBody('variant-photo', [
          { title: 'Белый', priceMinor: 450_000, stockQty: 1, axisValues: { Цвет: 'Белый' } },
        ]),
      )
      .expect(201);
    productIds.push(created.body.id);

    const response = await seller1
      .patch(`/api/seller/products/${created.body.id}`)
      .send({
        variants: [
          {
            id: created.body.variants[0].id,
            title: 'Белый',
            priceMinor: 450_000,
            attributes: {},
            axisValues: { Цвет: 'Белый' },
            imageMediaId: '11111111-1111-4111-8111-111111111111',
          },
        ],
      })
      .expect(422);

    expect(response.body.code).toBe('VARIANT_IMAGE_INVALID');
  });

  it('публичная карточка отдаёт оси, SKU и imageUrl варианта', async () => {
    const created = await seller1
      .post('/api/seller/products')
      .send(
        productBody('variant-card', [
          {
            title: 'Белый S',
            priceMinor: 450_000,
            stockQty: 2,
            axisValues: { Цвет: 'Белый', Размер: 'S' },
            sku: 'SKU-C1',
          },
          {
            title: 'Чёрный M',
            priceMinor: 470_000,
            stockQty: 1,
            axisValues: { Цвет: 'Чёрный', Размер: 'M' },
            sku: 'SKU-C2',
          },
        ]),
      )
      .expect(201);
    productIds.push(created.body.id);

    await seller1.post(`/api/seller/products/${created.body.id}/publish`).expect(201);

    const card = await request(server)
      .get(`/api/shops/${shop1.slug}/products/variant-card`)
      .expect(200);

    expect(card.body.variants).toHaveLength(2);
    expect(card.body.variants[0]).toMatchObject({
      axisValues: { Цвет: 'Белый', Размер: 'S' },
      sku: 'SKU-C1',
      imageUrl: null,
    });
  });
});


import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { EmbeddingProvider } from '../../src/modules/search/index.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { registerUser } from '../support/auth.js';
import { FakeEmbeddingProvider } from '../support/fake-embedding-provider.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const categorySlug = `e2e-rec-cat${suffix}`;
const shopSlug = `e2e-rec-shop${suffix}`;
const DIMENSIONS = 1024;

type Agent = ReturnType<typeof request.agent>;

interface Fixture {
  readonly productId: string;
  readonly variantId: string;
  readonly slug: string;
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let provider: FakeEmbeddingProvider;

let seller: Agent;
let buyer: Agent;
let popularViewer: Agent;
let sellerId = '';
let buyerId = '';
let shopId = '';
let categoryId = '';
let model = '';

const ids: Record<string, Fixture> = {};
const productIds: string[] = [];
const accountIds: string[] = [];
const orderIds: string[] = [];
const checkoutIds: string[] = [];
const idempotencyKeys: string[] = [];

function basis(a: number, b: number, c: number): number[] {
  const vector = Array.from({ length: DIMENSIONS }, () => 0);
  vector[0] = a;
  vector[1] = b;
  vector[2] = c;
  return vector;
}

const vectorViewed = basis(1, 0, 0);
const vectorNear = basis(0.95, 0.05, 0);
const vectorFar = basis(0, 1, 0);

async function login(agent: Agent, email: string): Promise<string> {
  const session = await registerUser(agent, email);
  accountIds.push(session.userId);
  return session.userId;
}

async function createProduct(
  key: string,
  options: {
    readonly title: string;
    readonly priceMinor?: number;
    readonly stockQty?: number;
    readonly salesCount?: number;
    readonly isHidden?: boolean;
    readonly vector?: number[];
  },
): Promise<Fixture> {
  const slug = `rec-${key}${suffix}`;
  const priceMinor = options.priceMinor ?? 100_000;
  const stockQty = options.stockQty ?? 5;
  const publishedAt = new Date('2026-01-01T00:00:00.000Z');
  const product = await prisma.product.create({
    data: {
      shopId,
      categoryId,
      slug,
      title: options.title,
      description: `${options.title} для e2e рекомендаций`,
      materials: ['шерсть'],
      tags: ['уют'],
      imageUrls: [`https://media.test/${slug}.webp`],
      status: 'PUBLISHED',
      isHidden: options.isHidden ?? false,
      publishedAt,
      priceFromMinor: priceMinor,
      salesCount: options.salesCount ?? 0,
    },
  });
  const variant = await prisma.productVariant.create({
    data: {
      productId: product.id,
      shopId,
      title: 'Основной',
      priceMinor,
      stockQty,
      isDefault: true,
    },
  });
  productIds.push(product.id);

  const sourceHash = `hash-${product.id}`;
  await prisma.productSearchDoc.create({
    data: {
      productId: product.id,
      shopId,
      categoryPath: `/${categorySlug}/`,
      title: options.title,
      slug,
      imageCardUrls: [`https://media.test/${slug}-card.webp`],
      imageThumbUrls: [`https://media.test/${slug}-thumb.webp`],
      document: `${options.title}. ${options.title} для рекомендаций.`,
      priceFromMinor: priceMinor,
      inStock: stockQty > 0,
      isPublished: true,
      isHidden: options.isHidden ?? false,
      salesCount: options.salesCount ?? 0,
      sourceHash,
      publishedAt,
    },
  });

  if (options.vector) {
    await prisma.$executeRaw`
      INSERT INTO "search"."ProductEmbedding"
        ("productId", "model", "sourceHash", "embedding", "updatedAt")
      VALUES
        (${product.id}, ${model}, ${sourceHash},
         ${`[${options.vector.join(',')}]`}::vector, now())
    `;
  }

  const fixture = { productId: product.id, variantId: variant.id, slug };
  ids[key] = fixture;
  return fixture;
}

function card(agent: Agent, fixture: Fixture) {
  return agent.get(`/api/shops/${shopSlug}/products/${fixture.slug}`);
}

function recommendations(agent: Agent) {
  return agent.get('/api/recommendations');
}

async function checkout(
  agent: Agent,
  fixture: Fixture,
  key: string,
): Promise<request.Response> {
  await agent.delete('/api/cart').expect(204);
  await agent
    .post('/api/cart/items')
    .send({ variantId: fixture.variantId, qty: 1 })
    .expect(200);

  idempotencyKeys.push(key);
  const response = await agent
    .post('/api/checkout')
    .set('Idempotency-Key', key)
    .send({
      contactName: 'Иван Покупатель',
      contactPhone: '+7 900 111-22-33',
      delivery: [{ shopId, method: 'pickup' }],
    })
    .expect(201);

  checkoutIds.push(response.body.checkoutId as string);
  for (const order of response.body.orders ?? []) {
    orderIds.push(order.id as string);
  }
  return response;
}

describe('Этап 7: рекомендации', () => {
  beforeAll(async () => {
    provider = new FakeEmbeddingProvider(DIMENSIONS);
    model = provider.model;

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(EmbeddingProvider)
      .useValue(provider)
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    seller = request.agent(server);
    buyer = request.agent(server);
    popularViewer = request.agent(server);

    sellerId = await login(seller, `e2e-rec-seller${suffix}@example.com`);
    buyerId = await login(buyer, `e2e-rec-buyer${suffix}@example.com`);
    await login(popularViewer, `e2e-rec-popular${suffix}@example.com`);

    const category = await prisma.category.create({
      data: {
        slug: categorySlug,
        name: 'E2E рекомендации',
        path: `/${categorySlug}/`,
        depth: 0,
        position: 0,
      },
    });
    categoryId = category.id;
    await prisma.searchCategory.create({
      data: { slug: categorySlug, path: `/${categorySlug}/`, name: 'E2E рекомендации' },
    });

    const shop = await prisma.shop.create({
      data: {
        ownerUserId: sellerId,
        slug: shopSlug,
        name: 'Мастерская рекомендаций',
        status: 'ACTIVE',
        contactPhone: '+7 900 000-00-00',
        pickupAddress: 'ул. Рекомендаций, 1',
        pickupAvailable: true,
        shippingPriceMinor: 0,
      },
    });
    shopId = shop.id;

    await createProduct('viewed-a', {
      title: 'Плед A',
      vector: vectorViewed,
    });
    await createProduct('viewed-b', {
      title: 'Плед B',
      vector: vectorViewed,
    });
    await createProduct('viewed-c', {
      title: 'Плед C',
      vector: vectorViewed,
    });
    await createProduct('cart-d', {
      title: 'Плед D',
      vector: vectorViewed,
    });
    await createProduct('order-e', {
      title: 'Плед E',
    });
    await createProduct('near', {
      title: 'Близкий плед',
      vector: vectorNear,
    });
    await createProduct('far', {
      title: 'Далёкий плед',
      vector: vectorFar,
    });
    await createProduct('hidden', {
      title: 'Скрытый плед',
      salesCount: 100,
      isHidden: true,
      vector: vectorViewed,
    });
    await createProduct('out-of-stock', {
      title: 'Плед без остатка',
      salesCount: 90,
      stockQty: 0,
      vector: vectorViewed,
    });
    await createProduct('popular-a', {
      title: 'Популярный плед A',
      salesCount: 10,
    });
    await createProduct('popular-b', {
      title: 'Популярный плед B',
      salesCount: 1,
    });
  });

  afterAll(async () => {
    await prisma.userInteraction.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.cart.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.paymentDeal.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.orderStatusHistory.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.checkout.deleteMany({ where: { id: { in: checkoutIds } } });
    await prisma.idempotencyRecord.deleteMany({ where: { key: { in: idempotencyKeys } } });
    await prisma.embeddingJob.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productSearchDoc.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.productEmbedding.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.stockMovement.deleteMany({
      where: { variant: { productId: { in: productIds } } },
    });
    await prisma.stockReservation.deleteMany({
      where: { variant: { productId: { in: productIds } } },
    });
    await prisma.productVariant.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.searchCategory.deleteMany({ where: { slug: categorySlug } });
    await app?.close();
  });

  it('аноним получает 401', async () => {
    const response = await request(server).get('/api/recommendations').expect(401);
    expect(response.body.code).toBe('UNAUTHORIZED');
  });

  it('новый пользователь получает популярное и degraded: true', async () => {
    const response = await recommendations(popularViewer).expect(200);

    expect(response.body.degraded).toBe(true);
    const itemIds = (response.body.items as { id: string }[]).map((item) => item.id);
    expect(itemIds.slice(0, 2)).toEqual([
      ids['popular-a']?.productId,
      ids['popular-b']?.productId,
    ]);
    expect(itemIds).not.toContain(ids.hidden?.productId);
    expect(itemIds).not.toContain(ids['out-of-stock']?.productId);
  });

  it('три просмотра и корзина меняют выдачу; купленное и корзина исключены', async () => {
    for (const key of ['viewed-a', 'viewed-b', 'viewed-c']) {
      await card(buyer, ids[key]!).expect(200);
    }
    await buyer
      .post('/api/cart/items')
      .send({ variantId: ids['cart-d']!.variantId, qty: 1 })
      .expect(200);

    const response = await recommendations(buyer).expect(200);

    expect(response.body.degraded).toBe(false);
    const itemIds = (response.body.items as { id: string }[]).map((item) => item.id);
    expect(itemIds[0]).toBe(ids.near?.productId);
    for (const key of ['viewed-a', 'viewed-b', 'viewed-c', 'cart-d', 'hidden', 'out-of-stock']) {
      expect(itemIds).not.toContain(ids[key]?.productId);
    }

    await expect(
      prisma.userInteraction.count({ where: { userId: buyerId, kind: 'VIEW' } }),
    ).resolves.toBe(3);
  });

  it('оплаченный заказ исключается, сигнал ORDER пишется один раз', async () => {
    await checkout(buyer, ids['order-e']!, `rec-order${suffix}`);

    const response = await recommendations(buyer).expect(200);

    expect(response.body.degraded).toBe(false);
    const itemIds = (response.body.items as { id: string }[]).map((item) => item.id);
    expect(itemIds).not.toContain(ids['order-e']?.productId);
    expect(itemIds[0]).toBe(ids.near?.productId);

    await expect(
      prisma.userInteraction.count({ where: { userId: buyerId, kind: 'ORDER' } }),
    ).resolves.toBe(1);
  });

  it('владелец мастерской не пишет VIEW о своём товаре', async () => {
    await card(seller, ids['viewed-a']!).expect(200);

    await expect(
      prisma.userInteraction.count({ where: { userId: sellerId } }),
    ).resolves.toBe(0);
  });
});
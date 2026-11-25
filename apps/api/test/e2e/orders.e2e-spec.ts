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
const categorySlug = `e2e-orders-cat${suffix}`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;

let seller1: Agent;
let seller2: Agent;
let buyer: Agent;
let other: Agent;
let shop1Id = '';
let shop2Id = '';
let categoryId = '';
let variant1Id = '';
let variant2Id = '';
let priceProductId = '';
let priceVariantId = '';
let raceVariantId = '';

const accountIds: string[] = [];
const shopIds: string[] = [];
const productIds: string[] = [];
const orderIds: string[] = [];
const checkoutIds: string[] = [];
const idempotencyKeys: string[] = [];

function productBody(slug: string, priceMinor: number, stockQty: number): unknown {
  return {
    categoryId,
    slug,
    title: `Заказ ${slug}`,
    description: 'Товар для e2e заказов',
    materials: ['шерсть'],
    tags: ['заказ'],
    imageUrls: [`https://example.com/${slug}.webp`],
    variants: [{ title: 'Основной', priceMinor, stockQty }],
  };
}

async function loginSeller(agent: Agent, email: string, slug: string): Promise<string> {
  const login = await agent.post('/api/auth/dev-login').send({ email }).expect(200);
  const shop = await agent
    .post('/api/shops')
    .send({
      name: `Мастерская ${slug}`,
      slug,
      city: 'Москва',
      contactPhone: '+7 900 000-00-00',
      pickupAddress: 'ул. Тестовая, 1',
      shippingPriceMinor: 50_000,
      pickupAvailable: true,
    })
    .expect(201);
  accountIds.push(login.body.user.userId);
  shopIds.push(shop.body.shop.id);
  return shop.body.shop.id;
}

async function createAndPublish(
  agent: Agent,
  slug: string,
  priceMinor: number,
  stockQty: number,
): Promise<{ productId: string; variantId: string }> {
  const created = await agent
    .post('/api/seller/products')
    .send(productBody(slug, priceMinor, stockQty))
    .expect(201);
  await agent.post(`/api/seller/products/${created.body.id}/publish`).expect(201);
  productIds.push(created.body.id);
  return { productId: created.body.id, variantId: created.body.variants[0].id };
}

function checkoutBody(key: string, overrides: Record<string, unknown> = {}) {
  idempotencyKeys.push(key);
  return {
    key,
    body: {
      contactName: 'Иван Покупатель',
      contactPhone: '+7 900 111-22-33',
      delivery: [
        { shopId: shop1Id, method: 'shipping', address: 'Москва, ул. Покупателя, 2' },
        { shopId: shop2Id, method: 'pickup' },
      ],
      ...overrides,
    },
  };
}

function remember(response: request.Response): void {
  checkoutIds.push(response.body.checkoutId);
  for (const order of response.body.orders ?? []) {
    orderIds.push(order.id);
  }
}

describe('Этап 6: checkout и заказы', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: {
        slug: categorySlug,
        name: 'E2E заказы',
        path: `/${categorySlug}/`,
        depth: 0,
        position: 0,
      },
    });
    categoryId = category.id;

    seller1 = request.agent(server);
    seller2 = request.agent(server);
    buyer = request.agent(server);
    other = request.agent(server);

    shop1Id = await loginSeller(
      seller1,
      `e2e-order-seller1${suffix}@example.com`,
      `eo-shop1${suffix}`,
    );
    shop2Id = await loginSeller(
      seller2,
      `e2e-order-seller2${suffix}@example.com`,
      `eo-shop2${suffix}`,
    );

    const first = await createAndPublish(seller1, `eo-pled-a${suffix}`, 100_000, 5);
    const second = await createAndPublish(seller2, `eo-pled-b${suffix}`, 200_000, 5);
    variant1Id = first.variantId;
    variant2Id = second.variantId;

    const priceProduct = await createAndPublish(seller1, `eo-pled-price${suffix}`, 150_000, 5);
    priceProductId = priceProduct.productId;
    priceVariantId = priceProduct.variantId;

    const raceProduct = await createAndPublish(seller1, `eo-pled-race${suffix}`, 120_000, 1);
    raceVariantId = raceProduct.variantId;

    const logged = await buyer
      .post('/api/auth/dev-login')
      .send({ email: `e2e-order-buyer${suffix}@example.com` })
      .expect(200);
    accountIds.push(logged.body.user.userId);

    const otherLogged = await other
      .post('/api/auth/dev-login')
      .send({ email: `e2e-order-other${suffix}@example.com` })
      .expect(200);
    accountIds.push(otherLogged.body.user.userId);
  });

  afterAll(async () => {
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
    await prisma.product.deleteMany({ where: { shopId: { in: shopIds } } });
    await prisma.shop.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('checkout двух мастерских создаёт два заказа, автооплату и чистит корзину', async () => {
    await buyer.post('/api/cart/items').send({ variantId: variant1Id, qty: 2 }).expect(200);
    await buyer.post('/api/cart/items').send({ variantId: variant2Id, qty: 1 }).expect(200);

    const { key, body } = checkoutBody(`checkout-ok${suffix}`);
    const response = await buyer
      .post('/api/checkout')
      .set('Idempotency-Key', key)
      .send(body)
      .expect(201);

    remember(response);
    expect(response.body.status).toBe('COMPLETED');
    expect(response.body.orders).toHaveLength(2);
    expect(response.body.totalMinor).toBe(100_000 * 2 + 50_000 + 200_000);

    const byShop = new Map(
      response.body.orders.map((order: { shopId: string }) => [order.shopId, order]),
    );
    expect(byShop.get(shop1Id)).toMatchObject({
      status: 'PAID',
      isPickup: false,
      itemsTotalMinor: 200_000,
      shippingCostMinor: 50_000,
      totalMinor: 250_000,
      platformFeeMinor: 20_000,
      sellerPayoutMinor: 230_000,
      paymentStatus: 'SUCCEEDED',
    });
    expect(byShop.get(shop2Id)).toMatchObject({
      status: 'PAID',
      isPickup: true,
      totalMinor: 200_000,
      platformFeeMinor: 20_000,
      sellerPayoutMinor: 180_000,
    });

    const cart = await buyer.get('/api/cart').expect(200);
    expect(cart.body.items).toEqual([]);

    const orders = await buyer.get('/api/orders').expect(200);
    expect(orders.body).toHaveLength(2);

    const details = await buyer.get(`/api/orders/${response.body.orders[0].id}`).expect(200);
    expect(details.body.history.map((entry: { toStatus: string }) => entry.toStatus)).toEqual([
      'PENDING_PAYMENT',
      'PAID',
    ]);

    const shopOrders = await seller1.get('/api/seller/orders').expect(200);
    expect(shopOrders.body.every((order: { shopId: string }) => order.shopId === shop1Id)).toBe(
      true,
    );
  });

  it('повтор с тем же Idempotency-Key после очистки корзины возвращает сохранённый ответ', async () => {
    const { key, body } = checkoutBody(`checkout-ok${suffix}`);
    const response = await buyer
      .post('/api/checkout')
      .set('Idempotency-Key', key)
      .send(body)
      .expect(201);

    expect(response.body.orders).toHaveLength(2);
    expect(response.body.checkoutId).toBe(checkoutIds[0]);

    const reused = await buyer
      .post('/api/checkout')
      .set('Idempotency-Key', key)
      .send({ ...body, contactName: 'Другой человек' })
      .expect(409);
    expect(reused.body.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('чужие заказы не видны, а самовывоз отправляется без трек-номера', async () => {
    const shopOrders = await seller2.get('/api/seller/orders').expect(200);
    const pickupOrder = shopOrders.body.find(
      (order: { isPickupSnapshot: boolean }) => order.isPickupSnapshot,
    );
    expect(pickupOrder).toBeDefined();

    await other.get(`/api/orders/${pickupOrder.id}`).expect(404);
    await other.get(`/api/orders/${orderIds[0]}`).expect(404);

    const shipped = await seller2
      .post(`/api/seller/orders/${pickupOrder.id}/ship`)
      .send({})
      .expect(201);
    expect(shipped.body.status).toBe('SHIPPED');

    const completed = await buyer
      .post(`/api/orders/${pickupOrder.id}/complete`)
      .send({})
      .expect(201);
    expect(completed.body.status).toBe('COMPLETED');
  });

  it('для доставки без трек-номера — 422 TRACKING_REQUIRED', async () => {
    const shopOrders = await seller1.get('/api/seller/orders').expect(200);
    const shippingOrder = shopOrders.body.find(
      (order: { isPickupSnapshot: boolean; status: string }) =>
        !order.isPickupSnapshot && order.status === 'PAID',
    );
    expect(shippingOrder).toBeDefined();

    const response = await seller1
      .post(`/api/seller/orders/${shippingOrder.id}/ship`)
      .send({})
      .expect(422);
    expect(response.body.code).toBe('TRACKING_REQUIRED');

    const cancelled = await seller1
      .post(`/api/seller/orders/${shippingOrder.id}/cancel`)
      .send({ reason: 'Нет материала' })
      .expect(201);
    expect(cancelled.body.status).toBe('CANCELLED');

    const variant = await prisma.productVariant.findUniqueOrThrow({ where: { id: variant1Id } });
    expect(variant.stockQty).toBe(5);
    expect(variant.reservedQty).toBe(0);
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: shippingOrder.id } });
    expect(payment.status).toBe('SUCCEEDED');
  });

  it('изменение цены после добавления в корзину — 409 PRICE_CHANGED', async () => {
    await buyer.post('/api/cart/items').send({ variantId: priceVariantId, qty: 1 }).expect(200);
    await seller1
      .patch(`/api/seller/products/${priceProductId}`)
      .send({
        variants: [
          { id: priceVariantId, title: 'Основной', attributes: {}, priceMinor: 160_000 },
        ],
      })
      .expect(200);

    const { key, body } = checkoutBody(`checkout-price${suffix}`, {
      delivery: [{ shopId: shop1Id, method: 'pickup' }],
    });
    const response = await buyer
      .post('/api/checkout')
      .set('Idempotency-Key', key)
      .send(body)
      .expect(409);
    expect(response.body.code).toBe('PRICE_CHANGED');
    await buyer.delete('/api/cart').expect(204);
  });

  it('гонка за последним экземпляром: один checkout успешен, второй — 409', async () => {
    await buyer.post('/api/cart/items').send({ variantId: raceVariantId, qty: 1 }).expect(200);
    await other.post('/api/cart/items').send({ variantId: raceVariantId, qty: 1 }).expect(200);

    const first = checkoutBody(`checkout-race-a${suffix}`, {
      delivery: [{ shopId: shop1Id, method: 'pickup' }],
    });
    const second = checkoutBody(`checkout-race-b${suffix}`, {
      delivery: [{ shopId: shop1Id, method: 'pickup' }],
    });

    const [responseA, responseB] = await Promise.all([
      buyer.post('/api/checkout').set('Idempotency-Key', first.key).send(first.body),
      other.post('/api/checkout').set('Idempotency-Key', second.key).send(second.body),
    ]);

    expect([responseA.status, responseB.status].sort()).toEqual([201, 409]);
    const failed = responseA.status === 409 ? responseA : responseB;
    expect(failed.body.code).toBe('OUT_OF_STOCK');
    const succeeded = responseA.status === 201 ? responseA : responseB;
    remember(succeeded);
  });

  it('buyer cancel недоступен после автооплаты', async () => {
    const orderId = orderIds[0];
    const response = await buyer
      .post(`/api/orders/${orderId}/cancel`)
      .send({ reason: 'передумал' })
      .expect(412);
    expect(response.body.code).toBe('INVALID_STATUS_TRANSITION');
  });
});
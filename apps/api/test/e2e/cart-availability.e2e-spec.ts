import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { OrderService } from '../../src/modules/orders/index.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { approveShop, registerUser } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const categorySlug = `e2e-avail-cat${suffix}`;

/** Окно оплаты и резерв после checkout — 15 минут. */
const PAYMENT_TTL_MINUTES = 15;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let seller: Agent;
let buyerA: Agent;
let buyerB: Agent;
let shopId = '';
let categoryId = '';
let variant1Id = '';
let variant2Id = '';
const productIds: string[] = [];

const accountIds: string[] = [];
const shopIds: string[] = [];
const orderIds: string[] = [];
const checkoutIds: string[] = [];
const idempotencyKeys: string[] = [];

/** Каждый товар — последний экземпляр: корзина его не бронирует, решает checkout. */
function productBody(slug: string): unknown {
  return {
    categoryId,
    slug,
    title: `Последний экземпляр ${slug}`,
    description: 'Проверка доступности, пока товар лежит в чужой корзине',
    materials: ['глина'],
    tags: ['ручная работа'],
    imageUrls: [`https://example.com/${slug}.webp`],
    variants: [{ title: 'Основной', priceMinor: 120_000, stockQty: 1 }],
  };
}

async function createAndPublish(agent: Agent, slug: string): Promise<string> {
  const created = await agent
    .post('/api/seller/products')
    .send(productBody(slug))
    .expect(201);
  await agent.post(`/api/seller/products/${created.body.id}/publish`).expect(201);
  productIds.push(created.body.id);
  return created.body.variants[0].id as string;
}

function checkoutBody() {
  return {
    contactName: 'Покупатель доступности',
    contactPhone: '+7 900 333-44-55',
    delivery: [{ shopId, method: 'pickup' }],
  };
}

function startCheckout(agent: Agent, key: string) {
  idempotencyKeys.push(key);
  return agent.post('/api/checkout').set('Idempotency-Key', key).send(checkoutBody());
}

async function buyLastItem(agent: Agent, variantId: string, key: string): Promise<string> {
  await agent.post('/api/cart/items').send({ variantId, qty: 1 }).expect(200);
  const started = await startCheckout(agent, key).expect(201);
  const orderId = started.body.orders[0].id as string;
  checkoutIds.push(started.body.checkoutId);
  orderIds.push(orderId);

  idempotencyKeys.push(`pay-${key}`);
  await agent
    .post(`/api/orders/${orderId}/pay`)
    .set('Idempotency-Key', `pay-${key}`)
    .send({ action: 'approve' })
    .expect(201);
  return orderId;
}

function restoreEnv(key: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[key];
    return;
  }
  process.env[key] = value;
}

describe('Корзина не бронирует: доступность решает checkout', () => {
  const previousEnv = {
    mode: process.env.PAYMENT_FAKE_MODE,
    ui: process.env.PAYMENT_FAKE_UI,
    ttl: process.env.PAYMENT_TTL_MINUTES,
  };

  beforeAll(async () => {
    process.env.PAYMENT_FAKE_MODE = 'manual';
    process.env.PAYMENT_FAKE_UI = 'sbp';
    process.env.PAYMENT_TTL_MINUTES = String(PAYMENT_TTL_MINUTES);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: {
        slug: categorySlug,
        name: 'E2E доступность',
        path: `/${categorySlug}/`,
        depth: 0,
        position: 0,
      },
    });
    categoryId = category.id;

    seller = request.agent(server);
    buyerA = request.agent(server);
    buyerB = request.agent(server);

    const sellerLogin = await registerUser(seller, `e2e-avail-seller${suffix}@example.com`);
    accountIds.push(sellerLogin.userId);

    const shop = await seller
      .post('/api/shops')
      .send({
        name: 'Мастерская доступности',
        slug: `e2e-avail-shop${suffix}`,
        city: 'Тула',
        contactPhone: '+7 900 111-22-33',
        pickupAddress: 'ул. Последняя, 1',
        pickupAvailable: true,
      })
      .expect(201);
    shopId = shop.body.shop.id;
    shopIds.push(shopId);
    await approveShop(app, shopId);

    variant1Id = await createAndPublish(seller, `avail-sold${suffix}`);
    variant2Id = await createAndPublish(seller, `avail-window${suffix}`);

    const loginA = await registerUser(buyerA, `e2e-avail-buyer-a${suffix}@example.com`);
    const loginB = await registerUser(buyerB, `e2e-avail-buyer-b${suffix}@example.com`);
    accountIds.push(loginA.userId, loginB.userId);
  });

  afterAll(async () => {
    restoreEnv('PAYMENT_FAKE_MODE', previousEnv.mode);
    restoreEnv('PAYMENT_FAKE_UI', previousEnv.ui);
    restoreEnv('PAYMENT_TTL_MINUTES', previousEnv.ttl);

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

  it('окно оплаты и резерв — 15 минут', () => {
    expect(loadConfig().PAYMENT_TTL_MINUTES).toBe(PAYMENT_TTL_MINUTES);
  });

  it('позиция в корзине не занимает остаток', async () => {
    await buyerA.post('/api/cart/items').send({ variantId: variant1Id, qty: 1 }).expect(200);

    const variant = await prisma.productVariant.findUniqueOrThrow({
      where: { id: variant1Id },
      select: { stockQty: true, reservedQty: true },
    });
    expect(variant).toEqual({ stockQty: 1, reservedQty: 0 });
  });

  it('товар купили, пока он лежал в корзине: у A он недоступен и checkout даёт 409', async () => {
    await buyLastItem(buyerB, variant1Id, `avail-sold-b${suffix}`);

    const variant = await prisma.productVariant.findUniqueOrThrow({
      where: { id: variant1Id },
      select: { stockQty: true, reservedQty: true },
    });
    expect(variant).toEqual({ stockQty: 0, reservedQty: 0 });

    const cart = await buyerA.get('/api/cart').expect(200);
    expect(cart.body.hasUnavailable).toBe(true);
    expect(cart.body.items[0]).toMatchObject({
      variantId: variant1Id,
      qty: 1,
      availableQty: 0,
      isAvailable: false,
    });

    const failed = await startCheckout(buyerA, `avail-sold-a${suffix}`).expect(409);
    expect(failed.body.code).toBe('CART_ITEM_UNAVAILABLE');

    const reAdd = await buyerA
      .post('/api/cart/items')
      .send({ variantId: variant1Id, qty: 1 })
      .expect(409);
    expect(reAdd.body.code).toBe('QTY_EXCEEDS_STOCK');

    await buyerA.delete('/api/cart').expect(204);
  });

  it('пока B в окне оплаты, товар недоступен для A; после 15 минут — снова доступен', async () => {
    await buyerA.post('/api/cart/items').send({ variantId: variant2Id, qty: 1 }).expect(200);
    await buyerB.post('/api/cart/items').send({ variantId: variant2Id, qty: 1 }).expect(200);

    const started = await startCheckout(buyerB, `avail-window-b${suffix}`).expect(201);
    const orderId = started.body.orders[0].id as string;
    checkoutIds.push(started.body.checkoutId);
    orderIds.push(orderId);
    expect(started.body.orders[0]).toMatchObject({
      status: 'PENDING_PAYMENT',
      paymentStatus: 'REQUIRES_ACTION',
    });

    const reserved = await prisma.productVariant.findUniqueOrThrow({
      where: { id: variant2Id },
      select: { stockQty: true, reservedQty: true },
    });
    expect(reserved).toEqual({ stockQty: 1, reservedQty: 1 });

    const unavailable = await buyerA.get('/api/cart').expect(200);
    expect(unavailable.body.hasUnavailable).toBe(true);
    expect(unavailable.body.items[0]).toMatchObject({ isAvailable: false, availableQty: 0 });

    const blocked = await startCheckout(buyerA, `avail-window-a${suffix}`).expect(409);
    expect(blocked.body.code).toBe('CART_ITEM_UNAVAILABLE');

    // Окно оплаты истекло: заказ отменяется таймером, резерв возвращается.
    await prisma.order.update({
      where: { id: orderId },
      data: { createdAt: new Date(Date.now() - (PAYMENT_TTL_MINUTES + 1) * 60_000) },
    });
    const cancelled = await app.get(OrderService).expirePending();
    expect(cancelled).toBe(1);

    const released = await prisma.productVariant.findUniqueOrThrow({
      where: { id: variant2Id },
      select: { stockQty: true, reservedQty: true },
    });
    expect(released).toEqual({ stockQty: 1, reservedQty: 0 });
    expect((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).status).toBe(
      'CANCELLED',
    );

    const available = await buyerA.get('/api/cart').expect(200);
    expect(available.body.hasUnavailable).toBe(false);
    expect(available.body.items[0]).toMatchObject({ isAvailable: true, availableQty: 1 });

    const ordered = await startCheckout(buyerA, `avail-window-a2${suffix}`).expect(201);
    checkoutIds.push(ordered.body.checkoutId);
    orderIds.push(ordered.body.orders[0].id);
    expect(ordered.body.orders[0]).toMatchObject({
      status: 'PENDING_PAYMENT',
      paymentStatus: 'REQUIRES_ACTION',
    });
  });
});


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
const categorySlug = `e2e-vacation-${runId}`;
const shopSlug = `ev-shop${suffix}`;
const productSlug = `ev-pled${suffix}`;
const sellerEmail = `e2e-vacation-seller${suffix}@example.com`;
const buyerEmail = `e2e-vacation-buyer${suffix}@example.com`;

type Agent = ReturnType<typeof request.agent>;

const DAY_MS = 24 * 60 * 60 * 1000;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let seller: Agent;
let buyer: Agent;
let shopId = '';
let categoryId = '';
let productId = '';
let variantId = '';
let orderId = '';
const accountIds: string[] = [];
const productIds: string[] = [];
const checkoutIds: string[] = [];
const orderIds: string[] = [];
const idempotencyKeys: string[] = [];

function iso(offsetMs: number): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

function checkoutBody(key: string) {
  idempotencyKeys.push(key);
  return {
    key,
    body: {
      contactName: 'Иван Покупатель',
      contactPhone: '+7 900 111-22-33',
      delivery: [{ shopId, method: 'pickup' }],
    },
  };
}

describe('Этап 3.6: отпуск, приостановка и закрытие бренда', () => {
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
        name: 'E2E отпуск',
        path: `/${categorySlug}/`,
        depth: 0,
        position: 0,
      },
    });
    categoryId = category.id;

    seller = request.agent(server);
    buyer = request.agent(server);

    const sellerSession = await registerUser(seller, sellerEmail);
    accountIds.push(sellerSession.userId);
    const shop = await seller
      .post('/api/shops')
      .send({
        name: `Мастерская отпуска ${runId}`,
        slug: shopSlug,
        city: 'Москва',
        contactPhone: '+7 900 000-00-00',
        pickupAddress: 'ул. Тестовая, 1',
        shippingPriceMinor: 50_000,
        pickupAvailable: true,
      })
      .expect(201);
    shopId = shop.body.shop.id;
    await approveShop(app, shopId);

    const created = await seller
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: productSlug,
        title: 'Плед для отпуска',
        description: 'Товар для e2e отпуска бренда',
        materials: ['шерсть'],
        tags: ['отпуск'],
        imageUrls: ['https://example.com/vacation.webp'],
        variants: [{ title: 'Основной', priceMinor: 100_000, stockQty: 5 }],
      })
      .expect(201);
    productId = created.body.id;
    variantId = created.body.variants[0].id;
    productIds.push(productId);
    await seller.post(`/api/seller/products/${productId}/publish`).expect(201);

    const buyerSession = await registerUser(buyer, buyerEmail);
    accountIds.push(buyerSession.userId);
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
    await prisma.product.deleteMany({ where: { shopId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('отпуск HIDE_BUY: витрина показывает статус, покупка — 409 SHOP_ON_VACATION', async () => {
    // Товар лежит в корзине ещё до отпуска: checkout обязан его отклонить.
    await buyer.post('/api/cart/items').send({ variantId, qty: 1 }).expect(200);

    const vacation = await seller
      .post('/api/studio/vacation')
      .send({
        action: 'set',
        from: iso(-60_000),
        to: iso(2 * DAY_MS),
        mode: 'HIDE_BUY',
        message: 'Вернёмся через два дня',
      })
      .expect(201);
    expect(vacation.body).toMatchObject({
      status: 'ON_VACATION',
      vacation: {
        state: 'ACTIVE',
        mode: 'HIDE_BUY',
        hidesBuy: true,
        message: 'Вернёмся через два дня',
      },
    });

    const shop = await request(server).get(`/api/shops/${shopSlug}`).expect(200);
    expect(shop.body).toMatchObject({
      vacation: { state: 'ACTIVE', mode: 'HIDE_BUY', hidesBuy: true },
      acceptingOrders: false,
    });

    const card = await request(server)
      .get(`/api/shops/${shopSlug}/products/${productSlug}`)
      .expect(200);
    expect(card.body.shop).toMatchObject({
      vacation: { state: 'ACTIVE', hidesBuy: true },
      acceptingOrders: false,
    });
    expect(card.body.availability.canBuyNow).toBe(false);

    const { key, body } = checkoutBody(`vacation-hide${suffix}`);
    const blocked = await buyer
      .post('/api/checkout')
      .set('Idempotency-Key', key)
      .send(body)
      .expect(409);
    expect(blocked.body).toMatchObject({
      code: 'SHOP_ON_VACATION',
      details: { shopId, message: 'Вернёмся через два дня' },
    });

    const addBlocked = await buyer
      .post('/api/cart/items')
      .send({ variantId, qty: 1 })
      .expect(409);
    expect(addBlocked.body.code).toBe('SHOP_ON_VACATION');
  });

  it('отмена отпуска возвращает продажи: checkout проходит', async () => {
    const cancelled = await seller
      .post('/api/studio/vacation')
      .send({ action: 'cancel' })
      .expect(201);
    expect(cancelled.body).toEqual({ status: 'ACTIVE', vacation: null });

    const shop = await request(server).get(`/api/shops/${shopSlug}`).expect(200);
    expect(shop.body).toMatchObject({ vacation: null, acceptingOrders: true });

    const { key, body } = checkoutBody(`vacation-cancel${suffix}`);
    const response = await buyer
      .post('/api/checkout')
      .set('Idempotency-Key', key)
      .send(body)
      .expect(201);
    checkoutIds.push(response.body.checkoutId);
    orderId = response.body.orders[0].id;
    orderIds.push(orderId);
    expect(response.body.orders[0].status).toBe('PAID');
  });

  it('отпуск EXTEND_LEAD_TIME: покупка идёт, витрина помечает срок', async () => {
    const vacation = await seller
      .post('/api/studio/vacation')
      .send({
        action: 'set',
        from: iso(-60_000),
        to: iso(2 * DAY_MS),
        mode: 'EXTEND_LEAD_TIME',
      })
      .expect(201);
    expect(vacation.body).toMatchObject({
      status: 'ON_VACATION',
      vacation: { state: 'ACTIVE', mode: 'EXTEND_LEAD_TIME', hidesBuy: false },
    });

    const shop = await request(server).get(`/api/shops/${shopSlug}`).expect(200);
    expect(shop.body).toMatchObject({ acceptingOrders: true });

    await buyer.post('/api/cart/items').send({ variantId, qty: 1 }).expect(200);
    await buyer.delete('/api/cart').expect(204);

    await seller.post('/api/studio/vacation').send({ action: 'cancel' }).expect(201);
  });

  it('приостановленный бренд: витрина отвечает 410 SHOP_SUSPENDED (SYS-10)', async () => {
    await prisma.shop.update({ where: { id: shopId }, data: { status: 'SUSPENDED' } });

    const shop = await request(server).get(`/api/shops/${shopSlug}`).expect(410);
    expect(shop.body).toMatchObject({
      code: 'SHOP_SUSPENDED',
      details: { shopId, slug: shopSlug },
    });

    const card = await request(server)
      .get(`/api/shops/${shopSlug}/products/${productSlug}`)
      .expect(410);
    expect(card.body.code).toBe('SHOP_SUSPENDED');

    const list = await request(server).get('/api/shops').expect(200);
    expect(list.body.some((item: { slug: string }) => item.slug === shopSlug)).toBe(false);

    await prisma.shop.update({ where: { id: shopId }, data: { status: 'ACTIVE' } });
  });

  it('закрытие бренда: с открытым заказом ждёт, без открытых — закрывает', async () => {
    const requested = await seller.post('/api/studio/close-request').send({}).expect(201);
    expect(requested.body).toMatchObject({ status: 'ACTIVE', openOrders: 1 });
    expect(requested.body.closeRequestedAt).not.toBeNull();
    expect(requested.body.closedAt).toBeNull();

    const blocked = await buyer
      .post('/api/cart/items')
      .send({ variantId, qty: 1 })
      .expect(409);
    expect(blocked.body.code).toBe('SHOP_CLOSING');

    // Бренд отменяет открытый заказ — обязательств не остаётся.
    await seller.post(`/api/seller/orders/${orderId}/cancel`).send({}).expect(201);

    const closed = await seller.post('/api/studio/close-request').send({}).expect(201);
    expect(closed.body).toMatchObject({ status: 'CLOSED', openOrders: 0 });
    expect(closed.body.closedAt).not.toBeNull();

    const gone = await request(server).get(`/api/shops/${shopSlug}`).expect(404);
    expect(gone.body.code).toBe('SHOP_NOT_FOUND');

    const repeated = await seller.post('/api/studio/close-request').send({}).expect(201);
    expect(repeated.body).toMatchObject({ status: 'CLOSED', openOrders: 0 });
  });
});

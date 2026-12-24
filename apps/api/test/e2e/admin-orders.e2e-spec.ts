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
const shopSlug = `eao-shop${suffix}`;
const shopName = `Мастерская ${shopSlug}`;
const categorySlug = `e2e-admin-orders-cat${suffix}`;
const sellerEmail = `e2e-admin-orders-seller${suffix}@example.com`;
const buyer1Email = `e2e-admin-orders-buyer1${suffix}@example.com`;
const buyer2Email = `e2e-admin-orders-buyer2${suffix}@example.com`;
const adminEmail = `e2e-admin-orders-admin${suffix}@example.com`;
const moderatorEmail = `e2e-admin-orders-moderator${suffix}@example.com`;

type Agent = ReturnType<typeof request.agent>;

interface OrderItemSummary {
  readonly id: string;
  readonly number: string;
  readonly status: string;
  readonly totalMinor: number;
  readonly shopId: string;
  readonly shopName: string | null;
  readonly shopSlug: string | null;
  readonly buyerUserId: string;
  readonly buyerContacts: { readonly name: string; readonly phone: string } | null;
  readonly createdAt: string;
  readonly paidAt: string | null;
  readonly shippedAt: string | null;
  readonly completedAt: string | null;
}

interface OrderPage {
  readonly items: readonly OrderItemSummary[];
  readonly nextCursor: string | null;
}

interface CreatedOrder {
  readonly orderId: string;
  readonly number: string;
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let seller: Agent;
let buyer1: Agent;
let buyer2: Agent;
let admin: Agent;
let moderator: Agent;

let categoryId = '';
let shopId = '';
let variantId = '';
let productId = '';
let adminId = '';
let buyer1Id = '';
let buyer2Id = '';
let order1: CreatedOrder;
let order2: CreatedOrder;
let order3: CreatedOrder;

const accountIds: string[] = [];
const productIds: string[] = [];
const orderIds: string[] = [];
const checkoutIds: string[] = [];
const idempotencyKeys: string[] = [];

async function listOrders(query: string): Promise<OrderPage> {
  const response = await admin.get(`/api/admin/orders?${query}`).expect(200);
  return response.body as OrderPage;
}

async function buy(
  agent: Agent,
  key: string,
  name: string,
  phone: string,
): Promise<CreatedOrder> {
  idempotencyKeys.push(key);
  await agent.post('/api/cart/items').send({ variantId, qty: 1 }).expect(200);
  const response = await agent
    .post('/api/checkout')
    .set('Idempotency-Key', key)
    .send({ contactName: name, contactPhone: phone, delivery: [{ shopId, method: 'pickup' }] })
    .expect(201);
  checkoutIds.push(response.body.checkoutId as string);
  const order = response.body.orders[0] as { id: string; number: string };
  orderIds.push(order.id);
  return { orderId: order.id, number: order.number };
}

describe('Этап 6 «Демо v2»: заказы в админке (read-only)', () => {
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
        name: 'E2E админ-заказы',
        path: `/${categorySlug}/`,
        depth: 0,
        position: 0,
      },
    });
    categoryId = category.id;

    seller = request.agent(server);
    buyer1 = request.agent(server);
    buyer2 = request.agent(server);
    admin = request.agent(server);
    moderator = request.agent(server);

    const sellerSession = await registerUser(seller, sellerEmail);
    accountIds.push(sellerSession.userId);
    const shop = await seller
      .post('/api/shops')
      .send({
        name: shopName,
        slug: shopSlug,
        city: 'Москва',
        contactPhone: '+7 900 000-00-00',
        pickupAddress: 'ул. Тестовая, 1',
        shippingPriceMinor: 0,
        pickupAvailable: true,
      })
      .expect(201);
    shopId = shop.body.shop.id as string;
    await approveShop(app, shopId);

    const product = await seller
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: `eao-product${suffix}`,
        title: `Товар для админ-заказов ${runId}`,
        description: 'Товар для e2e админских заказов',
        materials: ['шерсть'],
        tags: ['заказ'],
        imageUrls: ['https://example.com/eao.webp'],
        variants: [{ title: 'Основной', priceMinor: 120_000, stockQty: 5 }],
      })
      .expect(201);
    productId = product.body.id as string;
    productIds.push(productId);
    variantId = product.body.variants[0].id as string;
    await seller.post(`/api/seller/products/${productId}/publish`).expect(201);

    buyer1Id = (await registerUser(buyer1, buyer1Email)).userId;
    buyer2Id = (await registerUser(buyer2, buyer2Email)).userId;
    adminId = (await registerUser(admin, adminEmail)).userId;
    const moderatorId = (await registerUser(moderator, moderatorEmail)).userId;
    accountIds.push(buyer1Id, buyer2Id, adminId, moderatorId);
    await prisma.accountRole.createMany({
      data: [
        { accountId: adminId, role: 'ADMIN' },
        { accountId: moderatorId, role: 'MODERATOR' },
      ],
    });

    order1 = await buy(buyer1, `eao-k1${suffix}`, 'Анна Покупатель', '+7 900 111-22-33');
    order2 = await buy(buyer2, `eao-k2${suffix}`, 'Борис Покупатель', '+7 900 444-55-66');
    order3 = await buy(buyer1, `eao-k3${suffix}`, 'Анна Покупатель', '+7 900 111-22-33');

    await seller
      .post(`/api/seller/orders/${order1.orderId}/ship`)
      .send({ carrierName: 'Почта России', trackingNumber: 'TRACK-1' })
      .expect(201);
    await seller
      .post(`/api/seller/orders/${order3.orderId}/cancel`)
      .send({ reason: 'Нет в наличии' })
      .expect(201);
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
    await prisma.roleChangeEvent.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('доступ только у ADMIN: гость 401, buyer/seller/moderator — 403', async () => {
    await request(server).get('/api/admin/orders').expect(401);
    for (const agent of [buyer1, seller, moderator]) {
      const denied = await agent.get(`/api/admin/orders?shopId=${shopId}`).expect(403);
      expect(denied.body.code).toBe('ROLE_REQUIRED');
      const detailDenied = await agent
        .get(`/api/admin/orders/${order1.orderId}`)
        .expect(403);
      expect(detailDenied.body.code).toBe('ROLE_REQUIRED');
    }

    await admin.get(`/api/admin/orders?shopId=${shopId}`).expect(200);
    await admin.get(`/api/admin/orders/${order1.orderId}`).expect(200);
  });

  it('список отдаёт сводку, снимок контактов и бренд, без позиций и email', async () => {
    const page = await listOrders(`shopId=${shopId}&limit=50`);
    expect(page.items).toHaveLength(3);

    const first = page.items.find((item) => item.id === order1.orderId);
    expect(first).toMatchObject({
      number: order1.number,
      status: 'SHIPPED',
      shopId,
      shopName,
      shopSlug,
      buyerUserId: buyer1Id,
      buyerContacts: { name: 'Анна Покупатель', phone: '+7 900 111-22-33' },
      completedAt: null,
    });
    expect(first?.totalMinor).toBe(120_000);
    expect(first?.createdAt).toBeTruthy();
    expect(first?.paidAt).toBeTruthy();
    expect(first?.shippedAt).toBeTruthy();
    expect(first).not.toHaveProperty('items');
    expect(first).not.toHaveProperty('history');
    expect(first).not.toHaveProperty('email');

    const paid = page.items.find((item) => item.id === order2.orderId);
    expect(paid).toMatchObject({
      status: 'PAID',
      buyerUserId: buyer2Id,
      buyerContacts: { name: 'Борис Покупатель', phone: '+7 900 444-55-66' },
    });

    const cancelled = page.items.find((item) => item.id === order3.orderId);
    expect(cancelled?.status).toBe('CANCELLED');
  });

  it('фильтры по статусу, бренду и покупателю, поиск по номеру', async () => {
    const byBuyer = await listOrders(`shopId=${shopId}&buyerUserId=${buyer1Id}&limit=50`);
    expect(byBuyer.items.map((item) => item.id).sort()).toEqual(
      [order1.orderId, order3.orderId].sort(),
    );

    const shipped = await listOrders(`shopId=${shopId}&status=SHIPPED`);
    expect(shipped.items.map((item) => item.id)).toEqual([order1.orderId]);

    const paid = await listOrders(`shopId=${shopId}&status=PAID`);
    expect(paid.items.map((item) => item.id)).toEqual([order2.orderId]);

    const cancelled = await listOrders(
      `shopId=${shopId}&buyerUserId=${buyer1Id}&status=CANCELLED`,
    );
    expect(cancelled.items.map((item) => item.id)).toEqual([order3.orderId]);

    const exact = await listOrders(
      `shopId=${shopId}&q=${encodeURIComponent(order2.number)}`,
    );
    expect(exact.items.map((item) => item.id)).toEqual([order2.orderId]);

    const partial = order1.number.slice(-6).toLowerCase();
    const byNumber = await listOrders(`shopId=${shopId}&q=${encodeURIComponent(partial)}`);
    expect(byNumber.items.map((item) => item.id)).toEqual([order1.orderId]);

    const unknownShop = await listOrders('shopId=no-such-shop&limit=5');
    expect(unknownShop.items).toEqual([]);
  });

  it('keyset-пагинация: страницы не пересекаются, курсор ведёт до конца', async () => {
    const base = `shopId=${shopId}&limit=1`;
    const first = await listOrders(base);
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).not.toBeNull();

    const second = await listOrders(
      `${base}&cursor=${encodeURIComponent(first.nextCursor ?? '')}`,
    );
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).not.toBeNull();

    const third = await listOrders(
      `${base}&cursor=${encodeURIComponent(second.nextCursor ?? '')}`,
    );
    expect(third.items).toHaveLength(1);
    expect(third.nextCursor).toBeNull();

    const ids = [...first.items, ...second.items, ...third.items].map((item) => item.id);
    expect(new Set(ids).size).toBe(3);
    expect(new Set(ids)).toEqual(new Set([order1.orderId, order2.orderId, order3.orderId]));
  });

  it('валидация query: статус, лимит и курсор', async () => {
    const badStatus = await admin.get('/api/admin/orders?status=UNKNOWN').expect(422);
    expect(badStatus.body.code).toBe('VALIDATION_ERROR');

    const badLimit = await admin.get('/api/admin/orders?limit=51').expect(422);
    expect(badLimit.body.code).toBe('VALIDATION_ERROR');

    const badCursor = await admin.get('/api/admin/orders?cursor=garbage').expect(422);
    expect(badCursor.body.code).toBe('INVALID_CURSOR');
  });

  it('карточка отдаёт позиции, историю, доставку и трек', async () => {
    const response = await admin.get(`/api/admin/orders/${order1.orderId}`).expect(200);
    expect(response.body).toMatchObject({
      id: order1.orderId,
      number: order1.number,
      status: 'SHIPPED',
      shopId,
      buyerUserId: buyer1Id,
      buyerContacts: { name: 'Анна Покупатель', phone: '+7 900 111-22-33' },
      isPickupSnapshot: true,
      carrierName: 'Почта России',
      trackingNumber: 'TRACK-1',
    });
    expect(typeof response.body.shippingMethodName).toBe('string');
    expect(response.body).not.toHaveProperty('email');

    expect(response.body.items).toHaveLength(1);
    expect(response.body.items[0]).toMatchObject({
      titleSnapshot: `Товар для админ-заказов ${runId}`,
      qty: 1,
      unitPriceMinor: 120_000,
      lineTotalMinor: 120_000,
    });

    const statuses = (response.body.history as { toStatus: string }[]).map(
      (entry) => entry.toStatus,
    );
    expect(statuses).toEqual(expect.arrayContaining(['PENDING_PAYMENT', 'PAID', 'SHIPPED']));

    const second = await admin.get(`/api/admin/orders/${order2.orderId}`).expect(200);
    expect(second.body.buyerContacts).toEqual({
      name: 'Борис Покупатель',
      phone: '+7 900 444-55-66',
    });

    const third = await admin.get(`/api/admin/orders/${order3.orderId}`).expect(200);
    expect(third.body).toMatchObject({ status: 'CANCELLED', cancelReason: 'Нет в наличии' });
  });

  it('неизвестный заказ — 404 ORDER_NOT_FOUND', async () => {
    const missing = await admin
      .get('/api/admin/orders/00000000-0000-7000-8000-000000000000')
      .expect(404);
    expect(missing.body.code).toBe('ORDER_NOT_FOUND');
  });
});
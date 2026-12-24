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
const categorySlug = `e2e-manual-cat${suffix}`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let seller: Agent;
let buyer: Agent;
let shopId = '';
let categoryId = '';
let variantId = '';
let productId = '';

const accountIds: string[] = [];
const shopIds: string[] = [];
const productIds: string[] = [];
const orderIds: string[] = [];
const checkoutIds: string[] = [];
const idempotencyKeys: string[] = [];

async function checkout(variantQty: number, key: string) {
  idempotencyKeys.push(key);
  await buyer.post('/api/cart/items').send({ variantId, qty: variantQty }).expect(200);
  return buyer
    .post('/api/checkout')
    .set('Idempotency-Key', key)
    .send({
      contactName: 'Ручной Покупатель',
      contactPhone: '+7 900 222-33-44',
      delivery: [{ shopId, method: 'pickup' }],
    })
    .expect(201);
}

function remember(response: request.Response): void {
  checkoutIds.push(response.body.checkoutId);
  orderIds.push(response.body.orders[0].id);
}

describe('Этап 6: manual-оплата и просрочка', () => {
  beforeAll(async () => {
    process.env.PAYMENT_FAKE_MODE = 'manual';
    process.env.PAYMENT_FAKE_UI = 'sbp';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: {
        slug: categorySlug,
        name: 'E2E manual',
        path: `/${categorySlug}/`,
        depth: 0,
        position: 0,
      },
    });
    categoryId = category.id;

    seller = request.agent(server);
    buyer = request.agent(server);

    const sellerLogin = await registerUser(seller, `e2e-manual-seller${suffix}@example.com`);
    accountIds.push(sellerLogin.userId);

    const shop = await seller
      .post('/api/shops')
      .send({
        name: 'Ручная мастерская',
        slug: `e2e-manual-shop${suffix}`,
        city: 'Казань',
        contactPhone: '+7 900 555-66-77',
        pickupAddress: 'ул. Ручная, 5',
        pickupAvailable: true,
      })
      .expect(201);
    shopId = shop.body.shop.id;
    shopIds.push(shopId);
    await approveShop(app, shopId);

    const product = await seller
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: `e2e-manual-product${suffix}`,
        title: 'Товар ручной оплаты',
        description: 'Проверка manual и просрочки',
        materials: ['глина'],
        tags: ['ручной'],
        imageUrls: [`https://example.com/manual${suffix}.webp`],
        variants: [{ title: 'Основной', priceMinor: 100_000, stockQty: 5 }],
      })
      .expect(201);
    productId = product.body.id;
    variantId = product.body.variants[0].id;
    productIds.push(productId);
    await seller.post(`/api/seller/products/${productId}/publish`).expect(201);

    const buyerLogin = await registerUser(buyer, `e2e-manual-buyer${suffix}@example.com`);
    accountIds.push(buyerLogin.userId);
  });

  afterAll(async () => {
    process.env.PAYMENT_FAKE_MODE = 'auto';
    process.env.PAYMENT_FAKE_UI = 'dev';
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

  it('manual checkout создаёт REQUIRES_ACTION, а approve подтверждает оплату', async () => {
    const response = await checkout(2, `manual-ok${suffix}`);
    remember(response);

    expect(response.body.orders[0]).toMatchObject({
      status: 'PENDING_PAYMENT',
      paymentStatus: 'REQUIRES_ACTION',
    });
    expect(response.body.orders[0].confirmationUrl).toContain(`/pay/sbp/${response.body.orders[0].id}`);

    const before = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } });
    expect(before.stockQty).toBe(5);
    expect(before.reservedQty).toBe(2);

    const cartBefore = await buyer.get('/api/cart').expect(200);
    expect(cartBefore.body.items[0].qty).toBe(2);

    const noKey = await buyer
      .post(`/api/orders/${response.body.orders[0].id}/pay`)
      .send({ action: 'approve' })
      .expect(422);
    expect(noKey.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');

    const paid = await buyer
      .post(`/api/orders/${response.body.orders[0].id}/pay`)
      .set('Idempotency-Key', `manual-pay-ok${suffix}`)
      .send({ action: 'approve' })
      .expect(201);
    idempotencyKeys.push(`manual-pay-ok${suffix}`);
    expect(paid.body).toMatchObject({ status: 'PAID', paymentStatus: 'SUCCEEDED' });

    const after = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } });
    expect(after.stockQty).toBe(3);
    expect(after.reservedQty).toBe(0);
    expect((await prisma.product.findUniqueOrThrow({ where: { id: productId } })).salesCount).toBe(2);

    const cartAfter = await buyer.get('/api/cart').expect(200);
    expect(cartAfter.body.items).toEqual([]);
  });

  it('decline отменяет заказ, освобождает резерв и оставляет корзину', async () => {
    const response = await checkout(1, `manual-decline${suffix}`);
    remember(response);

    const declined = await buyer
      .post(`/api/orders/${response.body.orders[0].id}/pay`)
      .set('Idempotency-Key', `manual-pay-decline${suffix}`)
      .send({ action: 'decline' })
      .expect(201);
    idempotencyKeys.push(`manual-pay-decline${suffix}`);
    expect(declined.body).toMatchObject({ status: 'CANCELLED', paymentStatus: 'FAILED' });

    const variant = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } });
    expect(variant.stockQty).toBe(3);
    expect(variant.reservedQty).toBe(0);

    const cart = await buyer.get('/api/cart').expect(200);
    expect(cart.body.items[0].qty).toBe(1);
    await buyer.delete('/api/cart').expect(204);
  });

  it('просроченный PENDING_PAYMENT отменяется таймером и снимает резерв', async () => {
    const response = await checkout(1, `manual-expire${suffix}`);
    remember(response);
    const orderId = response.body.orders[0].id;

    await prisma.order.update({
      where: { id: orderId },
      data: { createdAt: new Date(Date.now() - 16 * 60_000) },
    });

    const orders = app.get(OrderService);
    const cancelled = await orders.expirePending();
    expect(cancelled).toBe(1);

    const stored = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(stored.status).toBe('CANCELLED');
    expect(stored.cancelReason).toBe('Истекло время оплаты');

    const variant = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } });
    expect(variant.stockQty).toBe(3);
    expect(variant.reservedQty).toBe(0);

    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId } });
    expect(payment.status).toBe('CANCELLED');
  });

  it('повторный checkout с новым ключом даёт 409 UNPAID_ORDER_EXISTS, после отмены проходит', async () => {
    await buyer.delete('/api/cart').expect(204);
    const first = await checkout(1, `manual-dup-first${suffix}`);
    remember(first);
    const firstOrder = first.body.orders[0];
    const body = {
      contactName: 'Ручной Покупатель',
      contactPhone: '+7 900 222-33-44',
      delivery: [{ shopId, method: 'pickup' }],
    };

    idempotencyKeys.push(`manual-dup-second${suffix}`);
    const duplicate = await buyer
      .post('/api/checkout')
      .set('Idempotency-Key', `manual-dup-second${suffix}`)
      .send(body)
      .expect(409);
    expect(duplicate.body.code).toBe('UNPAID_ORDER_EXISTS');
    expect(duplicate.body.details).toEqual({
      orderId: firstOrder.id,
      number: firstOrder.number,
    });

    const cancelled = await buyer
      .post(`/api/orders/${firstOrder.id}/cancel`)
      .send({ reason: 'передумал' })
      .expect(201);
    expect(cancelled.body.status).toBe('CANCELLED');

    const afterCancel = await buyer
      .post('/api/checkout')
      .set('Idempotency-Key', `manual-dup-after${suffix}`)
      .send(body)
      .expect(201);
    idempotencyKeys.push(`manual-dup-after${suffix}`);
    remember(afterCancel);
    expect(afterCancel.body.orders[0]).toMatchObject({ status: 'PENDING_PAYMENT' });
  });
});
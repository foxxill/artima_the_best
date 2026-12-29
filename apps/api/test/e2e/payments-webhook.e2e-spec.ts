import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PaymentProvider } from '../../src/modules/orders/index.js';
import {
  PAYMENT_SIGNATURE_HEADER,
  signWebhookBody,
} from '../../src/modules/payments/index.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { approveShop, registerUser } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const categorySlug = `e2e-pay-cat${suffix}`;
const WEBHOOK_SECRET = 'fake-webhook-secret';

type Agent = ReturnType<typeof request.agent>;

interface ErrorBody {
  readonly code: string;
}

interface CheckoutBody {
  readonly checkoutId: string;
  readonly orders: readonly {
    readonly id: string;
    readonly shopId: string;
    readonly status: string;
    readonly paymentStatus: string;
  }[];
}

interface PaymentStatusBody {
  readonly paymentId: string;
  readonly status: string;
  readonly splits: readonly { readonly orderId: string; readonly status: string }[];
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;

let seller: Agent;
let sellerB: Agent;
let buyer: Agent;
let other: Agent;
let categoryId = '';
const shopIds: string[] = [];
const productIds: string[] = [];
const orderIds: string[] = [];
const checkoutIds: string[] = [];
const idempotencyKeys: string[] = [];
const accountIds: string[] = [];

/** Подписанный вебхук: подпись считается по тому же сырому телу, что уходит в запрос. */
function sendWebhook(payload: Record<string, unknown>, signature?: string) {
  const raw = JSON.stringify(payload);
  return request(server)
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json')
    .set(PAYMENT_SIGNATURE_HEADER, signature ?? signWebhookBody(raw, WEBHOOK_SECRET))
    .send(raw);
}

async function createShop(
  owner: Agent,
  slug: string,
  name: string,
): Promise<{ shopId: string; variantId: string }> {
  const shop = await owner
    .post('/api/shops')
    .send({
      name,
      slug: `${slug}${suffix}`,
      city: 'Москва',
      contactPhone: '+7 900 000-00-00',
      pickupAddress: 'ул. Платёжная, 1',
      shippingPriceMinor: 0,
      pickupAvailable: true,
    })
    .expect(201);
  const shopId = shop.body.shop.id as string;
  shopIds.push(shopId);
  await approveShop(app, shopId);

  const product = await owner
    .post('/api/seller/products')
    .send({
      categoryId,
      slug: `pay-product-${slug}${suffix}`,
      title: `Товар ${name}`,
      description: 'Проверка платежей и вебхуков',
      materials: ['керамика'],
      tags: ['платёж'],
      imageUrls: [`https://example.com/pay-${slug}${suffix}.webp`],
      variants: [{ title: 'Основной', priceMinor: 100_000, stockQty: 5 }],
    })
    .expect(201);
  productIds.push(product.body.id as string);
  await owner.post(`/api/seller/products/${product.body.id}/publish`).expect(201);
  return { shopId, variantId: product.body.variants[0].id as string };
}

describe('Этап 6.4: платёжный провайдер, вебхуки, split, аннулирование', () => {
  let shopA: { shopId: string; variantId: string };
  let shopB: { shopId: string; variantId: string };
  let checkout: CheckoutBody;
  let orderA = '';
  let orderB = '';

  beforeAll(async () => {
    process.env.PAYMENT_FAKE_MODE = 'manual';
    process.env.PAYMENT_FAKE_UI = 'dev';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    // Сырое тело нужно для проверки подписи вебхука (этап 6.4).
    app = moduleRef.createNestApplication({ rawBody: true });
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: {
        slug: categorySlug,
        name: 'E2E платежи',
        path: `/${categorySlug}/`,
        depth: 0,
        position: 0,
      },
    });
    categoryId = category.id;

    seller = request.agent(server);
    sellerB = request.agent(server);
    buyer = request.agent(server);
    other = request.agent(server);

    const sellerSession = await registerUser(seller, `e2e-pay-seller${suffix}@example.com`);
    const sellerBSession = await registerUser(sellerB, `e2e-pay-sellerb${suffix}@example.com`);
    const buyerSession = await registerUser(buyer, `e2e-pay-buyer${suffix}@example.com`);
    const otherSession = await registerUser(other, `e2e-pay-other${suffix}@example.com`);
    accountIds.push(
      sellerSession.userId,
      sellerBSession.userId,
      buyerSession.userId,
      otherSession.userId,
    );

    shopA = await createShop(seller, 'pay-a', 'Мастерская А');
    shopB = await createShop(sellerB, 'pay-b', 'Мастерская Б');

    await buyer.post('/api/cart/items').send({ variantId: shopA.variantId, qty: 1 }).expect(200);
    await buyer.post('/api/cart/items').send({ variantId: shopB.variantId, qty: 1 }).expect(200);

    const key = `pay-checkout${suffix}`;
    idempotencyKeys.push(key);
    const response = await buyer
      .post('/api/checkout')
      .set('Idempotency-Key', key)
      .send({
        contactName: 'Платёжный Покупатель',
        contactPhone: '+7 900 111-22-33',
        delivery: [
          { shopId: shopA.shopId, method: 'pickup' },
          { shopId: shopB.shopId, method: 'pickup' },
        ],
      })
      .expect(201);
    checkout = response.body as CheckoutBody;
    checkoutIds.push(checkout.checkoutId);
    orderA = checkout.orders.find((order) => order.shopId === shopA.shopId)?.id ?? '';
    orderB = checkout.orders.find((order) => order.shopId === shopB.shopId)?.id ?? '';
    orderIds.push(orderA, orderB);
  });

  afterAll(async () => {
    process.env.PAYMENT_FAKE_MODE = 'auto';
    process.env.PAYMENT_FAKE_UI = 'dev';
    await prisma.paymentEvent.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.paymentSplit.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.paymentDeal.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.orderStatusHistory.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.checkout.deleteMany({ where: { id: { in: checkoutIds } } });
    await prisma.idempotencyRecord.deleteMany({ where: { key: { in: idempotencyKeys } } });
    await prisma.cart.deleteMany({ where: { userId: { in: accountIds } } });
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

  it('checkout создаёт платёж и долю заказа в ожидании 3DS', async () => {
    expect(checkout.orders).toHaveLength(2);
    expect(checkout.orders.every((order) => order.status === 'PENDING_PAYMENT')).toBe(true);
    expect(checkout.orders.every((order) => order.paymentStatus === 'REQUIRES_ACTION')).toBe(true);

    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: orderA } });
    const split = await prisma.paymentSplit.findFirstOrThrow({ where: { orderId: orderA } });
    expect(payment.status).toBe('REQUIRES_ACTION');
    expect(split.status).toBe('AUTHORIZED');
    expect(split.captureMode).toBe('ON_ACCEPT');
    expect(split.amountMinor).toBe(split.platformFeeMinor + split.sellerPayoutMinor);
  });

  it('вебхук без верной подписи — 401 WEBHOOK_SIGNATURE_INVALID', async () => {
    const response = await sendWebhook(
      { id: `evt-bad${suffix}`, type: 'payment.failed', orderId: orderA },
      'deadbeef',
    ).expect(401);
    expect((response.body as ErrorBody).code).toBe('WEBHOOK_SIGNATURE_INVALID');

    const unsigned = await request(server)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ id: `evt-none${suffix}`, type: 'payment.failed', orderId: orderA }))
      .expect(401);
    expect((unsigned.body as ErrorBody).code).toBe('WEBHOOK_SIGNATURE_INVALID');
  });

  it('payment.failed аннулирует только свой заказ — частичное аннулирование', async () => {
    const response = await sendWebhook({
      id: `evt-failed${suffix}`,
      type: 'payment.failed',
      orderId: orderA,
    }).expect(200);
    expect(response.body).toMatchObject({ received: true, processed: true, duplicate: false });

    const failed = await prisma.order.findUniqueOrThrow({ where: { id: orderA } });
    expect(failed.status).toBe('CANCELLED');
    const failedPayment = await prisma.payment.findFirstOrThrow({ where: { orderId: orderA } });
    expect(failedPayment.status).toBe('FAILED');
    const failedSplit = await prisma.paymentSplit.findFirstOrThrow({ where: { orderId: orderA } });
    expect(failedSplit.status).toBe('CANCELLED');
    expect(failedSplit.cancelledAt).toBeInstanceOf(Date);

    // Второй бренд не затронут: аннулирование частичное, без возврата.
    const untouched = await prisma.order.findUniqueOrThrow({ where: { id: orderB } });
    expect(untouched.status).toBe('PENDING_PAYMENT');
    const untouchedPayment = await prisma.payment.findFirstOrThrow({ where: { orderId: orderB } });
    expect(untouchedPayment.status).toBe('REQUIRES_ACTION');
  });

  it('повторная доставка того же события не применяется второй раз', async () => {
    const historyBefore = await prisma.orderStatusHistory.count({ where: { orderId: orderA } });

    const repeat = await sendWebhook({
      id: `evt-failed${suffix}`,
      type: 'payment.failed',
      orderId: orderA,
    }).expect(200);
    expect(repeat.body).toMatchObject({ received: true, processed: false, duplicate: true });

    await expect(
      prisma.orderStatusHistory.count({ where: { orderId: orderA } }),
    ).resolves.toBe(historyBefore);
    await expect(
      prisma.paymentEvent.count({ where: { providerEventId: `evt-failed${suffix}` } }),
    ).resolves.toBe(1);
  });

  it('payment.authorized → capture → payment.captured переводит заказ в PAID', async () => {
    await sendWebhook({
      id: `evt-auth${suffix}`,
      type: 'payment.authorized',
      orderId: orderB,
    }).expect(200);

    const authorized = await prisma.payment.findFirstOrThrow({ where: { orderId: orderB } });
    expect(authorized.status).toBe('AUTHORIZED');
    const authorizedSplit = await prisma.paymentSplit.findFirstOrThrow({
      where: { orderId: orderB },
    });
    expect(authorizedSplit.status).toBe('AUTHORIZED');

    // Списание доли заказа — тот же вызов, что сделает принятие заказа брендом (этап 7.1).
    const captured = await app.get(PaymentProvider).capture(orderB);
    expect(captured.status).toBe('CAPTURED');
    const capturedPayment = await prisma.payment.findFirstOrThrow({ where: { orderId: orderB } });
    expect(capturedPayment.status).toBe('CAPTURED');

    await sendWebhook({
      id: `evt-captured${suffix}`,
      type: 'payment.captured',
      orderId: orderB,
    }).expect(200);

    const paid = await prisma.order.findUniqueOrThrow({ where: { id: orderB } });
    expect(paid.status).toBe('PAID');
    expect(paid.paidAt).toBeInstanceOf(Date);
  });

  it('GET /api/payments/:id/status отдаёт статус и доли только участнику заказа', async () => {
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: orderB } });

    const response = await buyer.get(`/api/payments/${payment.id}/status`).expect(200);
    const body = response.body as PaymentStatusBody;
    expect(body).toMatchObject({ paymentId: payment.id, orderId: orderB, status: 'CAPTURED' });
    expect(body.splits).toHaveLength(1);
    expect(body.splits[0]).toMatchObject({ orderId: orderB, status: 'CAPTURED' });

    await other.get(`/api/payments/${payment.id}/status`).expect(404);
    await request(server).get(`/api/payments/${payment.id}/status`).expect(401);
  });
});


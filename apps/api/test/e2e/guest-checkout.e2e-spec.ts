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
const categorySlug = `e2e-guest-cat${suffix}`;
const guestEmail = `e2e-guest-buyer${suffix}@example.com`;

type Agent = ReturnType<typeof request.agent>;

interface ErrorBody {
  readonly code: string;
}

interface CheckoutBody {
  readonly checkoutId: string;
  readonly orders: readonly { readonly id: string; readonly number: string }[];
}

interface TrackBody {
  readonly email: string;
  readonly orders: readonly {
    readonly id: string;
    readonly number: string;
    readonly status: string;
    readonly actions: { readonly canCancel: boolean; readonly canReportProblem: boolean };
  }[];
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;

let seller: Agent;
let shopId = '';
let variantId = '';
let categoryId = '';
const shopIds: string[] = [];
const productIds: string[] = [];
const orderIds: string[] = [];
const checkoutIds: string[] = [];
const idempotencyKeys: string[] = [];
const accountIds: string[] = [];

/** Гость: без входа, корзина живёт в cookie `guest_cart`. */
async function guestCheckout(
  email: string,
  key: string,
): Promise<{ body: CheckoutBody; token: string }> {
  const guest = request.agent(server);
  await guest.post('/api/cart/items').send({ variantId, qty: 1 }).expect(200);
  idempotencyKeys.push(key);
  const response = await guest
    .post('/api/checkout')
    .set('Idempotency-Key', key)
    .send({
      buyerEmail: email,
      contactName: 'Гостевой Покупатель',
      contactPhone: '+7 900 333-44-55',
      delivery: [{ shopId, method: 'pickup' }],
    })
    .expect(201);
  const body = response.body as CheckoutBody;
  checkoutIds.push(body.checkoutId);
  orderIds.push(...body.orders.map((order) => order.id));

  const outbox = await prisma.notificationOutbox.findFirstOrThrow({
    where: { recipientEmail: email, templateCode: 'order.track_link' },
    orderBy: { createdAt: 'desc' },
  });
  const data = outbox.data as { link?: string };
  const link = data.link ?? '';
  return { body, token: link.replace('/track/', '') };
}

describe('Этап 6.5: гостевой checkout, magic-link, привязка заказов', () => {
  let first: { body: CheckoutBody; token: string };
  let orderId = '';
  let orderNumber = '';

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
        name: 'E2E гость',
        path: `/${categorySlug}/`,
        depth: 0,
        position: 0,
      },
    });
    categoryId = category.id;

    seller = request.agent(server);
    const sellerSession = await registerUser(seller, `e2e-guest-seller${suffix}@example.com`);
    accountIds.push(sellerSession.userId);

    const shop = await seller
      .post('/api/shops')
      .send({
        name: 'Мастерская гостя',
        slug: `e2e-guest-shop${suffix}`,
        city: 'Москва',
        contactPhone: '+7 900 000-00-00',
        pickupAddress: 'ул. Гостевая, 1',
        shippingPriceMinor: 0,
        pickupAvailable: true,
      })
      .expect(201);
    shopId = shop.body.shop.id as string;
    shopIds.push(shopId);
    await approveShop(app, shopId);

    const product = await seller
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: `guest-product${suffix}`,
        title: 'Товар для гостя',
        description: 'Проверка гостевого checkout и magic-link',
        materials: ['дерево'],
        tags: ['гость'],
        imageUrls: [`https://example.com/guest${suffix}.webp`],
        variants: [{ title: 'Основной', priceMinor: 120_000, stockQty: 5 }],
      })
      .expect(201);
    productIds.push(product.body.id as string);
    variantId = product.body.variants[0].id as string;
    await seller.post(`/api/seller/products/${product.body.id}/publish`).expect(201);
  });

  afterAll(async () => {
    await prisma.guestOrderAccess.deleteMany({ where: { checkoutId: { in: checkoutIds } } });
    await prisma.paymentEvent.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.paymentSplit.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.payment.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.paymentDeal.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.orderStatusHistory.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.orderItem.deleteMany({ where: { orderId: { in: orderIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.checkout.deleteMany({ where: { id: { in: checkoutIds } } });
    await prisma.idempotencyRecord.deleteMany({ where: { key: { in: idempotencyKeys } } });
    await prisma.notificationOutbox.deleteMany({ where: { recipientEmail: guestEmail } });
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

  it('гость оформляет заказ без аккаунта и получает письмо со ссылкой', async () => {
    first = await guestCheckout(guestEmail, `guest-checkout${suffix}`);
    expect(first.body.orders).toHaveLength(1);
    orderId = first.body.orders[0]?.id ?? '';
    orderNumber = first.body.orders[0]?.number ?? '';
    expect(first.token.length).toBeGreaterThanOrEqual(32);

    const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
    expect(order.buyerUserId).toBeNull();
    expect(order.buyerEmailSnapshot).toBe(guestEmail);
    expect(order.status).toBe('PAID');

    const checkout = await prisma.checkout.findUniqueOrThrow({
      where: { id: first.body.checkoutId },
    });
    expect(checkout.buyerUserId).toBeNull();
    expect(checkout.buyerEmail).toBe(guestEmail);

    // В БД только хеш токена: сам токен из письма в базе не хранится.
    const access = await prisma.guestOrderAccess.findFirstOrThrow({
      where: { checkoutId: first.body.checkoutId },
    });
    expect(access.tokenHash).not.toBe(first.token);
    expect(access.tokenHash).toHaveLength(64);
  });

  it('checkout без email гостю недоступен — 422 EMAIL_REQUIRED', async () => {
    const guest = request.agent(server);
    await guest.post('/api/cart/items').send({ variantId, qty: 1 }).expect(200);
    const key = `guest-no-email${suffix}`;
    idempotencyKeys.push(key);
    const response = await guest
      .post('/api/checkout')
      .set('Idempotency-Key', key)
      .send({
        contactName: 'Гость без почты',
        contactPhone: '+7 900 333-44-55',
        delivery: [{ shopId, method: 'pickup' }],
      })
      .expect(422);
    expect((response.body as ErrorBody).code).toBe('EMAIL_REQUIRED');
  });

  it('ссылка из письма открывает трекинг заказа', async () => {
    const response = await request(server)
      .get(`/api/track/orders/${first.token}`)
      .expect(200);
    const body = response.body as TrackBody;
    expect(body.email).toBe(guestEmail);
    expect(body.orders).toHaveLength(1);
    expect(body.orders[0]).toMatchObject({
      id: orderId,
      number: orderNumber,
      status: 'PAID',
      actions: { canCancel: false, canReportProblem: true },
    });
  });

  it('POST /api/track/orders принимает email и номер, чужой email — 404', async () => {
    const sent = await request(server)
      .post('/api/track/orders')
      .send({ email: guestEmail, orderNumber })
      .expect(200);
    expect(sent.body).toMatchObject({ sent: true });

    const foreign = await request(server)
      .post('/api/track/orders')
      .send({ email: `other-${guestEmail}`, orderNumber })
      .expect(404);
    expect((foreign.body as ErrorBody).code).toBe('ORDER_NOT_FOUND');
  });

  it('гость сообщает о проблеме по ссылке — запись в истории заказа', async () => {
    const response = await request(server)
      .post(`/api/orders/${orderId}/guest-actions`)
      .send({ token: first.token, action: 'problem', reason: 'Не пришёл трек-номер' })
      .expect(200);
    expect(response.body).toMatchObject({ ok: true, status: 'PAID' });

    const history = await prisma.orderStatusHistory.findMany({
      where: { orderId, reason: { contains: 'сообщил о проблеме' } },
    });
    expect(history).toHaveLength(1);
    expect(history[0]?.meta).toMatchObject({ kind: 'GUEST_PROBLEM', email: guestEmail });
  });

  it('истёкшая ссылка — 410 LINK_EXPIRED', async () => {
    const second = await guestCheckout(guestEmail, `guest-expired${suffix}`);
    // CHECK-инвариант «срок позже создания»: сдвигаем обе даты в прошлое.
    await prisma.guestOrderAccess.updateMany({
      where: { checkoutId: second.body.checkoutId },
      data: {
        createdAt: new Date(Date.now() - 120_000),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const response = await request(server)
      .get(`/api/track/orders/${second.token}`)
      .expect(410);
    expect((response.body as ErrorBody).code).toBe('LINK_EXPIRED');
  });

  it('регистрация с тем же email привязывает заказы к аккаунту', async () => {
    const buyer = request.agent(server);
    const session = await registerUser(buyer, guestEmail);
    accountIds.push(session.userId);

    const claimed = await buyer
      .post('/api/auth/claim-orders')
      .send({ token: first.token })
      .expect(200);
    expect(claimed.body).toMatchObject({ claimed: 1 });

    const orders = await buyer.get('/api/orders').expect(200);
    expect(orders.body).toHaveLength(1);
    expect(orders.body[0]).toMatchObject({ id: orderId, number: orderNumber });

    // После привязки ссылка отзывается: гостевая ссылка больше не действует.
    const revoked = await request(server)
      .get(`/api/track/orders/${first.token}`)
      .expect(410);
    expect((revoked.body as ErrorBody).code).toBe('LINK_REVOKED');
  });
});


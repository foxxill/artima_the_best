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
const categorySlug = `e2e-checkout-cat${suffix}`;

type Agent = ReturnType<typeof request.agent>;

interface ErrorBody {
  readonly code: string;
}

interface SessionBody {
  readonly id: string;
  readonly step: string;
  readonly canSubmit: boolean;
  readonly blockers: readonly string[];
  readonly totals: {
    readonly itemsMinor: number;
    readonly shippingMinor: number;
    readonly taxMinor: number;
    readonly totalMinor: number;
  };
  readonly tax: { readonly rateBps: number; readonly taxMinor: number; readonly note: string };
  readonly groups: readonly {
    readonly shopId: string;
    readonly selectedMethodId: string | null;
    readonly deliveryAvailable: boolean;
    readonly deliveryError: string | null;
    readonly shippingCostMinor: number;
    readonly deliveryOptions: readonly {
      readonly methodId: string;
      readonly code: string;
      readonly priceMinor: number;
      readonly available: boolean;
    }[];
  }[];
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;

let seller1: Agent;
let seller2: Agent;
let buyer: Agent;
let shop1Id = '';
let shop2Id = '';
let categoryId = '';
let variant1Id = '';
let variant2Id = '';
let courierMethodId = '';

const accountIds: string[] = [];
const shopIds: string[] = [];
const productIds: string[] = [];
const orderIds: string[] = [];
const checkoutIds: string[] = [];
const idempotencyKeys: string[] = [];

function productBody(slug: string, priceMinor: number): unknown {
  return {
    categoryId,
    slug,
    title: `Товар ${slug}`,
    description: 'Товар для e2e checkout-сессии',
    materials: ['шерсть'],
    tags: ['заказ'],
    imageUrls: [`https://example.com/${slug}.webp`],
    variants: [{ title: 'Основной', priceMinor, stockQty: 5 }],
  };
}

async function loginSeller(agent: Agent, email: string, slug: string): Promise<string> {
  const session = await registerUser(agent, email);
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
  await approveShop(app, shop.body.shop.id);
  accountIds.push(session.userId);
  shopIds.push(shop.body.shop.id);
  return shop.body.shop.id;
}

async function createAndPublish(
  agent: Agent,
  slug: string,
  priceMinor: number,
): Promise<{ productId: string; variantId: string }> {
  const created = await agent
    .post('/api/seller/products')
    .send(productBody(slug, priceMinor))
    .expect(201);
  await agent.post(`/api/seller/products/${created.body.id}/publish`).expect(201);
  productIds.push(created.body.id);
  return { productId: created.body.id, variantId: created.body.variants[0].id };
}

async function addToCart(agent: Agent, variantId: string, qty = 1): Promise<void> {
  await agent.post('/api/cart/items').send({ variantId, qty }).expect(200);
}

function checkoutKey(): string {
  const key = `checkout-${runId}-${idempotencyKeys.length + 1}`;
  idempotencyKeys.push(key);
  return key;
}

describe('Этап 6.2: checkout-сессия, доставка по брендам, налоги', () => {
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
        name: 'E2E checkout',
        path: `/${categorySlug}/`,
        depth: 0,
        position: 0,
      },
    });
    categoryId = category.id;

    seller1 = request.agent(server);
    seller2 = request.agent(server);
    buyer = request.agent(server);

    shop1Id = await loginSeller(
      seller1,
      `e2e-checkout-s1${suffix}@example.com`,
      `e2e-checkout-shop1${suffix}`,
    );
    shop2Id = await loginSeller(
      seller2,
      `e2e-checkout-s2${suffix}@example.com`,
      `e2e-checkout-shop2${suffix}`,
    );

    const first = await createAndPublish(seller1, `checkout-a${suffix}`, 200_000);
    const second = await createAndPublish(seller2, `checkout-b${suffix}`, 150_000);
    variant1Id = first.variantId;
    variant2Id = second.variantId;

    // Профиль доставки бренда 1: курьер по Москве и самовывоз.
    const profile = await seller1
      .put('/api/studio/shipping')
      .send({
        handlingDays: 1,
        methods: [
          {
            code: 'courier',
            name: 'Курьер по Москве',
            kind: 'COURIER',
            tariffKind: 'FIX',
            tariffMinor: 30_000,
            minDays: 1,
            maxDays: 3,
            zones: ['Москва'],
          },
          {
            code: 'pickup',
            name: 'Самовывоз',
            kind: 'PICKUP',
            tariffKind: 'FIX',
            tariffMinor: 0,
            minDays: 0,
            maxDays: 0,
          },
        ],
      })
      .expect(200);
    courierMethodId = profile.body.methods[0].id as string;

    const logged = await registerUser(buyer, `e2e-checkout-buyer${suffix}@example.com`);
    accountIds.push(logged.userId);
  });

  afterAll(async () => {
    await prisma.cart.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.checkoutSession.deleteMany({ where: { buyerUserId: { in: accountIds } } });
    await prisma.stockReservation.deleteMany({
      where: { variantId: { in: [variant1Id, variant2Id] } },
    });
    await prisma.stockMovement.deleteMany({
      where: { variantId: { in: [variant1Id, variant2Id] } },
    });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.checkout.deleteMany({ where: { id: { in: checkoutIds } } });
    await prisma.idempotencyRecord.deleteMany({ where: { key: { in: idempotencyKeys } } });
    await prisma.shippingProfile.deleteMany({ where: { shopId: { in: shopIds } } });
    await prisma.embeddingJob.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.shop.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app.close();
  });

  it('сессия отдаёт группы по брендам, методы доставки и налог', async () => {
    await addToCart(buyer, variant1Id);
    await addToCart(buyer, variant2Id);

    const opened = await buyer.post('/api/checkout/session').expect(200);
    const session = opened.body as SessionBody;
    expect(session.groups).toHaveLength(2);
    expect(session.blockers).toContain('CONTACT_REQUIRED');
    expect(session.blockers).toContain('CONSENT_REQUIRED');
    expect(session.tax.rateBps).toBe(2000);
    expect(session.tax.note).toBe('НДС включён в цену');

    const group1 = session.groups.find((group) => group.shopId === shop1Id);
    expect(group1?.deliveryOptions.map((option) => option.code)).toEqual(['courier', 'pickup']);
    // Без адреса зональный курьер недоступен, самовывоз — всегда доступен.
    expect(group1?.deliveryOptions[0]?.available).toBe(false);
    expect(group1?.deliveryOptions[1]?.available).toBe(true);
  });

  it('шаги контакта, доставки и оплаты собирают сессию', async () => {
    await buyer
      .patch('/api/checkout/session/contact')
      .send({ contactName: 'Иван Покупатель', contactPhone: '+7 900 111-22-33' })
      .expect(200);

    const shipping = await buyer
      .patch('/api/checkout/session/shipping')
      .send({
        address: { line: 'Москва, ул. Покупателя, 2', city: 'Москва', region: 'Москва' },
        delivery: [
          { shopId: shop1Id, methodId: courierMethodId, address: 'Москва, ул. Покупателя, 2' },
          { shopId: shop2Id, methodId: `legacy:${shop2Id}:pickup` },
        ],
      })
      .expect(200);
    expect((shipping.body as SessionBody).step).toBe('PAYMENT');

    const payment = await buyer
      .patch('/api/checkout/session/payment')
      .send({ paymentMethod: 'fake', consents: { offer: true, privacy: true } })
      .expect(200);
    const session = payment.body as SessionBody;
    expect(session.step).toBe('REVIEW');
    expect(session.canSubmit).toBe(true);
    expect(session.totals.shippingMinor).toBe(30_000);
    expect(session.totals.totalMinor).toBe(200_000 + 150_000 + 30_000);
    expect(session.totals.taxMinor).toBeGreaterThan(0);
  });

  it('адрес вне зоны доставки — 422 DELIVERY_NOT_AVAILABLE', async () => {
    const response = await buyer
      .patch('/api/checkout/session/shipping')
      .send({
        address: {
          line: 'Владивосток, ул. Дальняя, 1',
          city: 'Владивосток',
          region: 'Приморский край',
        },
        delivery: [
          { shopId: shop1Id, methodId: courierMethodId, address: 'Владивосток, ул. Дальняя, 1' },
        ],
      })
      .expect(422);
    expect((response.body as ErrorBody).code).toBe('DELIVERY_NOT_AVAILABLE');
  });

  it('checkout по сессии создаёт два заказа с разными методами', async () => {
    const review = await buyer.get('/api/checkout/session/review').expect(200);
    const session = review.body as SessionBody;

    const response = await buyer
      .post('/api/checkout')
      .set('Idempotency-Key', checkoutKey())
      .send({ sessionId: session.id })
      .expect(201);
    checkoutIds.push(response.body.checkoutId);
    expect(response.body.orders).toHaveLength(2);
    for (const order of response.body.orders) {
      orderIds.push(order.id);
    }

    const orders = await prisma.order.findMany({
      where: { id: { in: response.body.orders.map((order: { id: string }) => order.id) } },
    });
    const courierOrder = orders.find((order) => order.shopId === shop1Id);
    const pickupOrder = orders.find((order) => order.shopId === shop2Id);
    expect(courierOrder?.shippingCostMinor).toBe(30_000);
    expect(courierOrder?.shippingMethodId).toBe(courierMethodId);
    expect(courierOrder?.shippingMethodName).toBe('Курьер по Москве');
    expect(pickupOrder?.isPickupSnapshot).toBe(true);
    expect(pickupOrder?.shippingCostMinor).toBe(0);

    const closed = await prisma.checkoutSession.findUnique({ where: { id: session.id } });
    expect(closed?.status).toBe('COMPLETED');
  });

  it('без согласий checkout по сессии — 422 CONSENT_REQUIRED', async () => {
    await addToCart(buyer, variant1Id);
    const opened = await buyer.post('/api/checkout/session').expect(200);
    const session = opened.body as SessionBody;
    await buyer
      .patch('/api/checkout/session/contact')
      .send({ contactName: 'Иван Покупатель', contactPhone: '+7 900 111-22-33' })
      .expect(200);

    const response = await buyer
      .post('/api/checkout')
      .set('Idempotency-Key', checkoutKey())
      .send({ sessionId: session.id })
      .expect(422);
    expect((response.body as ErrorBody).code).toBe('CONSENT_REQUIRED');
  });
});



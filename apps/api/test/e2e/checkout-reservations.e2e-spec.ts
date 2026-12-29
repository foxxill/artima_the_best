import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { ReservationSweeper } from '../../src/modules/orders/application/reservation-sweeper.worker.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { approveShop, registerUser } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const categorySlug = `e2e-reserve-cat${suffix}`;

type Agent = ReturnType<typeof request.agent>;

interface ErrorBody {
  readonly code: string;
}

interface SessionBody {
  readonly id: string;
  readonly groups: readonly {
    readonly reservation: { readonly status: string; readonly expiresAt: string | null };
  }[];
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;

let seller: Agent;
let buyerA: Agent;
let buyerB: Agent;
let shopId = '';
let categoryId = '';
let variantId = '';

const accountIds: string[] = [];
const shopIds: string[] = [];
const productIds: string[] = [];

async function addToCart(agent: Agent): Promise<void> {
  await agent.post('/api/cart/items').send({ variantId, qty: 1 }).expect(200);
}

describe('Этап 6.3: резервы, гонки, частичная недоступность', () => {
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
        name: 'E2E резервы',
        path: `/${categorySlug}/`,
        depth: 0,
        position: 0,
      },
    });
    categoryId = category.id;

    seller = request.agent(server);
    buyerA = request.agent(server);
    buyerB = request.agent(server);

    const sellerSession = await registerUser(seller, `e2e-reserve-seller${suffix}@example.com`);
    accountIds.push(sellerSession.userId);
    const shop = await seller
      .post('/api/shops')
      .send({
        name: `Мастерская резервов ${suffix}`,
        slug: `e2e-reserve-shop${suffix}`,
        city: 'Москва',
        contactPhone: '+7 900 000-00-00',
        pickupAddress: 'ул. Тестовая, 1',
        shippingPriceMinor: 0,
        pickupAvailable: true,
      })
      .expect(201);
    shopId = shop.body.shop.id;
    shopIds.push(shopId);
    await approveShop(app, shopId);

    const created = await seller
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: `reserve-single${suffix}`,
        title: 'Единственный экземпляр',
        description: 'Ваза ручной работы, один экземпляр',
        materials: ['керамика'],
        tags: ['ваза'],
        imageUrls: [`https://example.com/reserve-${suffix}.webp`],
        availabilityMode: 'ONE_OF_A_KIND',
        variants: [{ title: 'Основной', priceMinor: 300_000, stockQty: 1 }],
      })
      .expect(201);
    productIds.push(created.body.id);
    variantId = created.body.variants[0].id as string;
    await seller.post(`/api/seller/products/${created.body.id}/publish`).expect(201);

    const first = await registerUser(buyerA, `e2e-reserve-a${suffix}@example.com`);
    const second = await registerUser(buyerB, `e2e-reserve-b${suffix}@example.com`);
    accountIds.push(first.userId, second.userId);
  });

  afterAll(async () => {
    await prisma.cart.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.checkoutSession.deleteMany({ where: { buyerUserId: { in: accountIds } } });
    await prisma.stockReservation.deleteMany({ where: { variantId } });
    await prisma.embeddingJob.deleteMany({ where: { productId: { in: productIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.shop.deleteMany({ where: { id: { in: shopIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app.close();
  });

  it('второй покупатель единственного экземпляра получает ITEM_RESERVED_BY_OTHER', async () => {
    // Оба покупателя успели положить экземпляр в корзину до резерва.
    await addToCart(buyerA);
    await addToCart(buyerB);

    await buyerA.post('/api/checkout/session').expect(200);
    const reserved = await buyerA.post('/api/checkout/session/reserve').expect(200);
    const session = reserved.body as SessionBody;
    expect(session.groups[0]?.reservation.status).toBe('ACTIVE');

    await buyerB.post('/api/checkout/session').expect(200);
    const conflict = await buyerB.post('/api/checkout/session/reserve').expect(409);
    expect((conflict.body as ErrorBody).code).toBe('ITEM_RESERVED_BY_OTHER');
  });

  it('отмена сессии снимает резерв и открывает экземпляр другому', async () => {
    await buyerA.delete('/api/checkout/session').expect(204);

    const reserved = await buyerB.post('/api/checkout/session/reserve').expect(200);
    expect((reserved.body as SessionBody).groups[0]?.reservation.status).toBe('ACTIVE');
  });

  it('истёкшая сессия закрывается воркером, резерв возвращается в продажу', async () => {
    const session = await prisma.checkoutSession.findFirstOrThrow({
      where: { buyerUserId: { in: accountIds }, status: 'OPEN' },
    });
    await prisma.checkoutSession.update({
      where: { id: session.id },
      data: {
        createdAt: new Date(Date.now() - 120_000),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const sweeper = app.get(ReservationSweeper);
    const expired = await sweeper.runOnce();
    expect(expired).toBeGreaterThan(0);

    const closed = await prisma.checkoutSession.findUnique({ where: { id: session.id } });
    expect(closed?.status).toBe('EXPIRED');

    const reservations = await prisma.stockReservation.findMany({
      where: { checkoutSessionId: session.id },
    });
    expect(reservations.every((reservation) => reservation.status === 'RELEASED')).toBe(true);

    const variant = await prisma.productVariant.findUniqueOrThrow({ where: { id: variantId } });
    expect(variant.reservedQty).toBe(0);
  });
});


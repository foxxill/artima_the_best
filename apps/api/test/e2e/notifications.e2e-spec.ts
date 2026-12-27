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
const categorySlug = `e2e-notif-cat${suffix}`;
const shopSlug = `e2e-notif-shop${suffix}`;
const oldProductSlug = `e2e-notif-old${suffix}`;
const newProductSlug = `e2e-notif-new${suffix}`;
const brandEmail = `e2e-notif-brand${suffix}@example.com`;
const buyerEmail = `e2e-notif-buyer${suffix}@example.com`;

type Agent = ReturnType<typeof request.agent>;

interface NotificationItemBody {
  readonly id: string;
  readonly type: 'newProduct' | 'orderStatus' | 'backInStock' | 'newOrder';
  readonly title: string;
  readonly link: string;
  readonly createdAt: string;
}

interface NotificationFeedBody {
  readonly items: readonly NotificationItemBody[];
  readonly unseenCount: number;
  readonly preferences: {
    readonly newProduct: boolean;
    readonly orderStatus: boolean;
    readonly backInStock: boolean;
    readonly newOrder: boolean;
  };
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let buyer: Agent;
let categoryId = '';
let shopId = '';
let oldProductId = '';
let newProductId = '';
let newVariantId = '';
let orderId = '';
let orderNumber = '';
const accountIds: string[] = [];
const checkoutIds: string[] = [];
const idempotencyKeys: string[] = [];

async function feed(agent: Agent): Promise<NotificationFeedBody> {
  const response = await agent.get('/api/me/notifications').expect(200);
  return response.body as NotificationFeedBody;
}

describe('Этап 4 «Кабинеты v1»: уведомления', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: 'E2E уведомления', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;

    brand = request.agent(server);
    buyer = request.agent(server);
    const brandSession = await registerUser(brand, brandEmail);
    const buyerSession = await registerUser(buyer, buyerEmail);
    accountIds.push(brandSession.userId, buyerSession.userId);

    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская уведомлений', slug: shopSlug, city: 'Пермь', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id;
    await approveShop(app, shopId);

    const oldProduct = await brand
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: oldProductSlug,
        title: 'Старая ваза',
        description: 'Товар опубликован до подписки покупателя.',
        materials: ['глина'],
        tags: [],
        imageUrls: [`https://example.com/${oldProductSlug}.webp`],
        variants: [{ title: 'Основной', priceMinor: 90_000, stockQty: 5 }],
      })
      .expect(201);
    oldProductId = oldProduct.body.id;
    const oldVariantId = oldProduct.body.variants[0].id as string;
    await brand.post(`/api/seller/products/${oldProductId}/publish`).expect(201);

    // Подписка оформляется после публикации первого товара: новинкой он уже не считается.
    await buyer.put(`/api/me/follows/${shopId}`).expect(204);

    const newProduct = await brand
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: newProductSlug,
        title: 'Новая свеча',
        description: 'Товар опубликован после подписки покупателя.',
        materials: ['воск'],
        tags: [],
        imageUrls: [`https://example.com/${newProductSlug}.webp`],
        variants: [{ title: 'Основной', priceMinor: 120_000, stockQty: 5 }],
      })
      .expect(201);
    newProductId = newProduct.body.id;
    newVariantId = newProduct.body.variants[0].id as string;
    await brand.post(`/api/seller/products/${newProductId}/publish`).expect(201);

    // Избранное + ручное пополнение остатка → событие «снова в наличии».
    await buyer.put(`/api/me/favorites/${oldProductId}`).expect(204);
    await brand
      .patch(`/api/seller/products/${oldProductId}/variants/${oldVariantId}/stock`)
      .send({ stockQty: 9, note: 'пополнение партии' })
      .expect(200);

    // Заказ: даёт событие статуса покупателю и «новый заказ» бренду.
    idempotencyKeys.push(`notif-${runId}`);
    await buyer.post('/api/cart/items').send({ variantId: newVariantId, qty: 1 }).expect(200);
    const checkout = await buyer
      .post('/api/checkout')
      .set('Idempotency-Key', `notif-${runId}`)
      .send({
        contactName: 'Покупатель уведомлений',
        contactPhone: '+7 900 000-11-22',
        delivery: [{ shopId, method: 'pickup' }],
      })
      .expect(201);
    checkoutIds.push(checkout.body.checkoutId);
    orderId = checkout.body.orders[0].id as string;
    orderNumber = checkout.body.orders[0].number as string;
    await brand.post(`/api/seller/orders/${orderId}/ship`).send({}).expect(201);
  });


  afterAll(async () => {
    await prisma.notificationSetting.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.favorite.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.brandFollow.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.payment.deleteMany({ where: { orderId: { in: [orderId] } } });
    await prisma.paymentDeal.deleteMany({ where: { orderId: { in: [orderId] } } });
    await prisma.orderStatusHistory.deleteMany({ where: { orderId: { in: [orderId] } } });
    await prisma.orderItem.deleteMany({ where: { orderId: { in: [orderId] } } });
    await prisma.order.deleteMany({ where: { id: { in: [orderId] } } });
    await prisma.checkout.deleteMany({ where: { id: { in: checkoutIds } } });
    await prisma.idempotencyRecord.deleteMany({ where: { key: { in: idempotencyKeys } } });
    await prisma.cart.deleteMany({ where: { userId: { in: accountIds } } });
    await prisma.embeddingJob.deleteMany({
      where: { productId: { in: [oldProductId, newProductId] } },
    });
    await prisma.productSearchDoc.deleteMany({
      where: { productId: { in: [oldProductId, newProductId] } },
    });
    await prisma.productEmbedding.deleteMany({
      where: { productId: { in: [oldProductId, newProductId] } },
    });
    await prisma.stockMovement.deleteMany({
      where: { variant: { productId: { in: [oldProductId, newProductId] } } },
    });
    await prisma.stockReservation.deleteMany({
      where: { variant: { productId: { in: [oldProductId, newProductId] } } },
    });
    await prisma.productModerationEvent.deleteMany({
      where: { productId: { in: [oldProductId, newProductId] } },
    });
    await prisma.productVariant.deleteMany({
      where: { productId: { in: [oldProductId, newProductId] } },
    });
    await prisma.product.deleteMany({ where: { id: { in: [oldProductId, newProductId] } } });
    await prisma.shopModerationEvent.deleteMany({ where: { shopId } });
    await prisma.brandApplication.deleteMany({ where: { shopId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('гость получает 401', async () => {
    await request(server).get('/api/me/notifications').expect(401);
    await request(server).post('/api/me/notifications/seen').expect(401);
  });

  it('лента покупателя собирает новинку, статус заказа и возврат в наличие', async () => {
    const body = await feed(buyer);
    const types = body.items.map((item) => item.type);

    expect(types).toContain('newProduct');
    expect(types).toContain('orderStatus');
    expect(types).toContain('backInStock');
    expect(types).not.toContain('newOrder');

    // Товар, опубликованный до подписки, новинкой не считается.
    const newProductIds = body.items
      .filter((item) => item.type === 'newProduct')
      .map((item) => item.id);
    expect(newProductIds).toEqual([`product:${newProductId}`]);

    const order = body.items.find((item) => item.type === 'orderStatus');
    expect(order?.title).toBe(`Заказ ${orderNumber}: отправлен`);
    expect(order?.link).toBe(`/orders/${orderId}`);

    const restock = body.items.find((item) => item.type === 'backInStock');
    expect(restock?.title).toBe('«Старая ваза» снова в наличии');
    expect(restock?.link).toContain(oldProductSlug);

    // Настройки ещё не сохранялись — все типы включены, все события непрочитаны.
    expect(body.preferences).toEqual({
      newProduct: true,
      orderStatus: true,
      backInStock: true,
      newOrder: true,
    });
    expect(body.unseenCount).toBe(body.items.length);
  });

  it('`POST /seen` обнуляет счётчик, `GET` сам его не сбрасывает', async () => {
    await buyer.post('/api/me/notifications/seen').expect(204);

    expect((await feed(buyer)).unseenCount).toBe(0);
    // Повторный GET не двигает `lastSeenAt`: счётчик остаётся нулевым.
    expect((await feed(buyer)).unseenCount).toBe(0);
  });

  it('выключенный тип не попадает в ленту и не читает порты', async () => {
    const patched = await buyer
      .patch('/api/me/notifications/preferences')
      .send({ newProduct: false })
      .expect(200);
    expect((patched.body as NotificationFeedBody['preferences']).newProduct).toBe(false);

    const body = await feed(buyer);
    expect(body.items.some((item) => item.type === 'newProduct')).toBe(false);
    expect(body.preferences.newProduct).toBe(false);

    // Возвращаем настройку: остальные тесты не должны зависеть от порядка.
    await buyer
      .patch('/api/me/notifications/preferences')
      .send({ newProduct: true })
      .expect(200);
    expect((await feed(buyer)).items.some((item) => item.type === 'newProduct')).toBe(true);
  });

  it('бренд видит оплату заказа в своей ленте', async () => {
    const body = await feed(brand);
    const sale = body.items.find((item) => item.type === 'newOrder');

    expect(sale?.title).toBe(`Новый заказ ${orderNumber}`);
    expect(sale?.link).toBe('/seller/orders');
    expect(body.preferences.newOrder).toBe(true);
  });
});


import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { registerUser } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const categorySlug = `e2e-brand-cat${suffix}`;
const shopSlug = `e2e-brand-shop${suffix}`;
const brandEmail = `e2e-brand-owner${suffix}@example.com`;
const adminEmail = `e2e-brand-admin${suffix}@example.com`;
const buyerEmail = `e2e-brand-buyer${suffix}@example.com`;
const productSlug = `svecha${suffix}`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let admin: Agent;
let buyer: Agent;
let categoryId = '';
let shopId = '';
let productId = '';
let brandId = '';
let adminId = '';
const accountIds: string[] = [];

const applicationBody = {
  legalName: 'ООО «Мастерская свечей»',
  inn: '7700000000',
  contactPerson: 'Анна Мастерова',
  contactEmail: 'brand@example.com',
  portfolioUrls: ['https://example.com/portfolio'],
  productionDescription: 'Свечи ручной работы из натурального воска, небольшие партии.',
  returnPolicy: 'Возврат в течение 14 дней при сохранении товарного вида и упаковки.',
  rightsConfirmed: true,
};

function decide(shopIdValue: string, body: Record<string, unknown>) {
  return admin.post(`/api/admin/shops/${shopIdValue}/decision`).send(body);
}

describe('Этап 3: допуск брендов', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: 'E2E бренды', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;

    brand = request.agent(server);
    admin = request.agent(server);
    buyer = request.agent(server);
    brandId = (await registerUser(brand, brandEmail)).userId;
    adminId = (await registerUser(admin, adminEmail)).userId;
    const buyerSession = await registerUser(buyer, buyerEmail);
    accountIds.push(brandId, adminId, buyerSession.userId);

    // Роли читаются из БД: cookie админа перевыпускать не нужно.
    await prisma.accountRole.create({ data: { accountId: adminId, role: 'ADMIN' } });

    const shop = await brand
      .post('/api/shops')
      .send({
        name: 'Мастерская свечей',
        slug: shopSlug,
        city: 'Тверь',
        contactPhone: '+7 900 333-44-55',
        pickupAddress: 'ул. Восковая, 7',
        pickupAvailable: true,
      })
      .expect(201);
    shopId = shop.body.shop.id;
  });

  afterAll(async () => {
    await prisma.embeddingJob.deleteMany({ where: { productId } });
    await prisma.productSearchDoc.deleteMany({ where: { productId } });
    await prisma.productEmbedding.deleteMany({ where: { productId } });
    await prisma.stockMovement.deleteMany({ where: { variant: { productId } } });
    await prisma.stockReservation.deleteMany({ where: { variant: { productId } } });
    await prisma.productVariant.deleteMany({ where: { productId } });
    await prisma.product.deleteMany({ where: { shopId } });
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

  it('до одобрения: заявки нет, витрина 404, публикация — 412', async () => {
    const mine = await brand.get('/api/shops/me').expect(200);
    expect(mine.body).toMatchObject({ status: 'DRAFT', returnPolicy: null });

    const application = await brand.get('/api/shops/me/application').expect(200);
    expect(application.body).toEqual({ status: 'DRAFT', application: null });

    await request(server).get(`/api/shops/${shopSlug}`).expect(404);

    const created = await brand
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: productSlug,
        title: 'Свеча восковая ручной работы',
        description: 'Свеча из натурального воска, ручная работа.',
        materials: ['воск'],
        tags: ['свеча'],
        imageUrls: [`https://example.com/${productSlug}.webp`],
        variants: [{ title: 'Основной', priceMinor: 120_000, stockQty: 3 }],
      })
      .expect(201);
    productId = created.body.id;

    const publish = await brand.post(`/api/seller/products/${productId}/publish`).expect(412);
    expect(publish.body.code).toBe('SHOP_NOT_ACTIVE');
    expect(publish.body.message).toBe('Бренд ещё не прошёл проверку');
  });

  it('подача заявки переводит бренд на проверку и сохраняет условия возврата', async () => {
    const submitted = await brand
      .post('/api/shops/me/application')
      .send(applicationBody)
      .expect(201);
    expect(submitted.body).toMatchObject({
      status: 'PENDING_REVIEW',
      application: {
        shopId,
        legalName: applicationBody.legalName,
        inn: applicationBody.inn,
        reviewMessage: null,
      },
    });

    const mine = await brand.get('/api/shops/me').expect(200);
    expect(mine.body).toMatchObject({
      status: 'PENDING_REVIEW',
      returnPolicy: applicationBody.returnPolicy,
    });

    const again = await brand.post('/api/shops/me/application').send(applicationBody).expect(412);
    expect(again.body.code).toBe('INVALID_STATUS_TRANSITION');
  });

  it('очередь и карточка бренда доступны только команде', async () => {
    const queue = await admin.get('/api/admin/shops').expect(200);
    const item = (queue.body as Array<{ shop: { id: string }; owner: { email: string } }>).find(
      (entry) => entry.shop.id === shopId,
    );
    expect(item).toMatchObject({
      shop: { id: shopId, status: 'PENDING_REVIEW' },
      application: { legalName: applicationBody.legalName },
      owner: { userId: brandId, email: brandEmail },
    });

    const review = await admin.get(`/api/admin/shops/${shopId}`).expect(200);
    expect(review.body.shop).toMatchObject({ id: shopId, status: 'PENDING_REVIEW' });
    expect(review.body.events).toHaveLength(1);
    expect(review.body.events[0]).toMatchObject({
      action: 'SUBMIT',
      fromStatus: 'DRAFT',
      toStatus: 'PENDING_REVIEW',
      actorUserId: brandId,
    });

    expect((await buyer.get('/api/admin/shops').expect(403)).body.code).toBe('ROLE_REQUIRED');
    expect((await buyer.get(`/api/admin/shops/${shopId}`).expect(403)).body.code).toBe(
      'ROLE_REQUIRED',
    );
  });

  it('решение требует причину и сообщение, бренд видит сообщение и подаёт заново', async () => {
    const noReason = await decide(shopId, { action: 'REQUEST_CHANGES' }).expect(422);
    expect(noReason.body.code).toBe('MODERATION_REASON_REQUIRED');

    const noMessage = await decide(shopId, {
      action: 'REQUEST_CHANGES',
      internalReason: 'мало информации о портфолио',
    }).expect(422);
    expect(noMessage.body.code).toBe('MODERATION_MESSAGE_REQUIRED');

    const changes = await decide(shopId, {
      action: 'REQUEST_CHANGES',
      internalReason: 'мало информации о портфолио',
      publicMessage: 'Добавьте, пожалуйста, ссылки на работы.',
    }).expect(201);
    expect(changes.body.shop.status).toBe('CHANGES_REQUESTED');
    expect(changes.body.application.reviewMessage).toBe('Добавьте, пожалуйста, ссылки на работы.');

    const visible = await brand.get('/api/shops/me/application').expect(200);
    expect(visible.body).toMatchObject({
      status: 'CHANGES_REQUESTED',
      application: { reviewMessage: 'Добавьте, пожалуйста, ссылки на работы.' },
    });

    const resubmitted = await brand
      .post('/api/shops/me/application')
      .send(applicationBody)
      .expect(201);
    expect(resubmitted.body).toMatchObject({
      status: 'PENDING_REVIEW',
      application: { reviewMessage: null },
    });

    const rejected = await decide(shopId, {
      action: 'REJECT',
      internalReason: 'не подходит ассортимент',
      publicMessage: 'К сожалению, не можем принять бренд сейчас.',
    }).expect(201);
    expect(rejected.body.shop.status).toBe('REJECTED');
    expect(rejected.body.application.reviewMessage).toBe(
      'К сожалению, не можем принять бренд сейчас.',
    );

    const again = await brand.post('/api/shops/me/application').send(applicationBody).expect(201);
    expect(again.body.status).toBe('PENDING_REVIEW');
  });

  it('свой бренд модерировать нельзя', async () => {
    await prisma.accountRole.create({ data: { accountId: brandId, role: 'MODERATOR' } });

    const review = await brand.get(`/api/admin/shops/${shopId}`).expect(403);
    expect(review.body.code).toBe('OWN_SHOP_MODERATION');

    const decision = await brand
      .post(`/api/admin/shops/${shopId}/decision`)
      .send({ action: 'APPROVE' })
      .expect(403);
    expect(decision.body.code).toBe('OWN_SHOP_MODERATION');
  });

  it('одобрение открывает публикацию, витрину, каталог и поиск', async () => {
    const approved = await decide(shopId, { action: 'APPROVE' }).expect(201);
    expect(approved.body.shop.status).toBe('ACTIVE');
    expect(approved.body.events.at(-1)).toMatchObject({
      action: 'APPROVE',
      fromStatus: 'PENDING_REVIEW',
      toStatus: 'ACTIVE',
      actorUserId: adminId,
    });

    await brand.post(`/api/seller/products/${productId}/publish`).expect(201);

    const catalog = await request(server).get(`/api/products?shop=${shopSlug}`).expect(200);
    expect(catalog.body.items.map((item: { id: string }) => item.id)).toContain(productId);

    const vitrina = await request(server).get(`/api/shops/${shopSlug}`).expect(200);
    expect(vitrina.body).toMatchObject({
      slug: shopSlug,
      name: 'Мастерская свечей',
      returnPolicy: applicationBody.returnPolicy,
    });
    expect(vitrina.body).not.toHaveProperty('ownerUserId');
    expect(vitrina.body).not.toHaveProperty('contactPhone');
    expect(vitrina.body).not.toHaveProperty('pickupAddress');

    const search = await request(server)
      .get(`/api/search?q=${encodeURIComponent('свеча')}&limit=48`)
      .expect(200);
    expect(search.body.items.map((item: { id: string }) => item.id)).toContain(productId);
  });

  it('SUSPEND убирает бренд из каталога и поиска, REINSTATE возвращает', async () => {
    const suspended = await decide(shopId, {
      action: 'SUSPEND',
      internalReason: 'жалоба на качество',
      publicMessage: 'Бренд приостановлен до выяснения обстоятельств.',
    }).expect(201);
    expect(suspended.body.shop.status).toBe('SUSPENDED');

    await request(server).get(`/api/shops/${shopSlug}`).expect(404);
    // Фильтр каталога по бренду идёт через витрину: приостановленный бренд даёт 404.
    await request(server).get(`/api/products?shop=${shopSlug}`).expect(404);
    const catalog = await request(server).get(`/api/products?category=${categorySlug}`).expect(200);
    expect(catalog.body.items.map((item: { id: string }) => item.id)).not.toContain(productId);
    const search = await request(server)
      .get(`/api/search?q=${encodeURIComponent('свеча')}&limit=48`)
      .expect(200);
    expect(search.body.items.map((item: { id: string }) => item.id)).not.toContain(productId);

    const reinstated = await decide(shopId, {
      action: 'REINSTATE',
      internalReason: 'обстоятельства выяснены',
    }).expect(201);
    expect(reinstated.body.shop.status).toBe('ACTIVE');

    const visible = await request(server).get(`/api/products?shop=${shopSlug}`).expect(200);
    expect(visible.body.items.map((item: { id: string }) => item.id)).toContain(productId);
  });

  it('недопустимый переход и неизвестный бренд', async () => {
    const invalid = await decide(shopId, { action: 'APPROVE' }).expect(412);
    expect(invalid.body.code).toBe('INVALID_STATUS_TRANSITION');

    const missing = await admin
      .get('/api/admin/shops/00000000-0000-7000-8000-000000000000')
      .expect(404);
    expect(missing.body.code).toBe('SHOP_NOT_FOUND');
  });
});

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
const categorySlug = `e2e-schedule-cat${suffix}`;
const shopSlug = `e2e-schedule-shop${suffix}`;
const otherShopSlug = `e2e-schedule-other${suffix}`;
const brandEmail = `e2e-schedule-brand${suffix}@example.com`;
const otherBrandEmail = `e2e-schedule-other-brand${suffix}@example.com`;
const buyerEmail = `e2e-schedule-buyer${suffix}@example.com`;
const missingProductId = '00000000-0000-7000-8000-000000000000';

type Agent = ReturnType<typeof request.agent>;

interface ScheduledProductBody {
  readonly id: string;
  readonly status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  readonly scheduledPublishAt: string | null;
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let otherBrand: Agent;
let buyer: Agent;
let categoryId = '';
let shopId = '';
let otherShopId = '';
let draftId = '';
let alienId = '';
const accountIds: string[] = [];

const daysAhead = (days: number): string =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

describe('Этап 7 «Кабинеты v1»: планирование публикаций', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    const category = await prisma.category.create({
      data: { slug: categorySlug, name: 'E2E расписание', path: `/${categorySlug}/`, depth: 0 },
    });
    categoryId = category.id;

    brand = request.agent(server);
    otherBrand = request.agent(server);
    buyer = request.agent(server);
    const brandSession = await registerUser(brand, brandEmail);
    const otherSession = await registerUser(otherBrand, otherBrandEmail);
    const buyerSession = await registerUser(buyer, buyerEmail);
    accountIds.push(brandSession.userId, otherSession.userId, buyerSession.userId);

    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская расписания', slug: shopSlug, city: 'Тула', pickupAvailable: true })
      .expect(201);
    shopId = shop.body.shop.id;
    await approveShop(app, shopId);

    const otherShop = await otherBrand
      .post('/api/shops')
      .send({ name: 'Другая мастерская', slug: otherShopSlug, city: 'Уфа', pickupAvailable: true })
      .expect(201);
    otherShopId = otherShop.body.shop.id;
    await approveShop(app, otherShopId);

    const draft = await brand
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: `e2e-schedule-item${suffix}`,
        title: 'Планируемая свеча',
        description: 'Черновик для проверки отложенной публикации.',
        materials: ['воск'],
        tags: [],
        imageUrls: [`https://example.com/${runId}-schedule.webp`],
        variants: [{ title: 'Основной', priceMinor: 99_000, stockQty: 3 }],
      })
      .expect(201);
    draftId = draft.body.id;

    const alien = await otherBrand
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: `e2e-schedule-alien${suffix}`,
        title: 'Чужой черновик',
        description: 'Товар другой мастерской для проверки доступа.',
        materials: ['глина'],
        tags: [],
        imageUrls: [`https://example.com/${runId}-alien.webp`],
        variants: [{ title: 'Основной', priceMinor: 55_000, stockQty: 1 }],
      })
      .expect(201);
    alienId = alien.body.id;
  });

  afterAll(async () => {
    for (const shop of [shopId, otherShopId]) {
      const products = await prisma.product.findMany({ where: { shopId: shop }, select: { id: true } });
      const productIds = products.map((item) => item.id);
      await prisma.embeddingJob.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productSearchDoc.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productEmbedding.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.stockMovement.deleteMany({ where: { variant: { productId: { in: productIds } } } });
      await prisma.stockReservation.deleteMany({
        where: { variant: { productId: { in: productIds } } },
      });
      await prisma.productModerationEvent.deleteMany({
        where: { productId: { in: productIds } },
      });
      await prisma.productImage.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.productVariant.deleteMany({ where: { productId: { in: productIds } } });
      await prisma.product.deleteMany({ where: { shopId: shop } });
    }
    await prisma.mediaUsage.deleteMany({ where: { ownerId: { in: [draftId, alienId] } } });
    await prisma.shopModerationEvent.deleteMany({ where: { shopId: { in: [shopId, otherShopId] } } });
    await prisma.brandApplication.deleteMany({ where: { shopId: { in: [shopId, otherShopId] } } });
    await prisma.shop.deleteMany({ where: { id: { in: [shopId, otherShopId] } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await app?.close();
  });

  it('расписание требует роль SELLER', async () => {
    await request(server)
      .post(`/api/seller/products/${draftId}/schedule`)
      .send({ publishAt: daysAhead(2) })
      .expect(401);
    await buyer
      .post(`/api/seller/products/${draftId}/schedule`)
      .send({ publishAt: daysAhead(2) })
      .expect(403);
  });

  it('ставит и перезаписывает дату публикации черновика', async () => {
    const first = await brand
      .post(`/api/seller/products/${draftId}/schedule`)
      .send({ publishAt: daysAhead(2) })
      .expect(201);
    expect((first.body as ScheduledProductBody).scheduledPublishAt).not.toBeNull();

    const secondDate = daysAhead(5);
    const second = await brand
      .post(`/api/seller/products/${draftId}/schedule`)
      .send({ publishAt: secondDate })
      .expect(201);
    const scheduled = (second.body as ScheduledProductBody).scheduledPublishAt;
    expect(scheduled).not.toBeNull();
    expect(new Date(scheduled ?? '').toISOString()).toBe(new Date(secondDate).toISOString());
  });

  it('снятие расписания идемпотентно', async () => {
    await brand.delete(`/api/seller/products/${draftId}/schedule`).expect(204);
    await brand.delete(`/api/seller/products/${draftId}/schedule`).expect(204);

    const list = await brand.get('/api/seller/products').expect(200);
    const product = (list.body as ScheduledProductBody[]).find((item) => item.id === draftId);
    expect(product?.scheduledPublishAt).toBeNull();
  });

  it('валидация даты: прошлое и дальше 90 дней — 422', async () => {
    await brand
      .post(`/api/seller/products/${draftId}/schedule`)
      .send({ publishAt: new Date(Date.now() - 60_000).toISOString() })
      .expect(422);
    await brand
      .post(`/api/seller/products/${draftId}/schedule`)
      .send({ publishAt: daysAhead(91) })
      .expect(422);
    await brand
      .post(`/api/seller/products/${draftId}/schedule`)
      .send({ publishAt: 'не дата' })
      .expect(422);
  });

  it('публикация и смена статуса снимают расписание', async () => {
    await brand
      .post(`/api/seller/products/${draftId}/schedule`)
      .send({ publishAt: daysAhead(1) })
      .expect(201);

    const published = await brand.post(`/api/seller/products/${draftId}/publish`).expect(201);
    expect((published.body as ScheduledProductBody).scheduledPublishAt).toBeNull();
  });

  it('опубликованный товар планировать нельзя — 412', async () => {
    await brand
      .post(`/api/seller/products/${draftId}/schedule`)
      .send({ publishAt: daysAhead(1) })
      .expect(412);
  });

  it('чужой или несуществующий товар — 404', async () => {
    await brand
      .post(`/api/seller/products/${alienId}/schedule`)
      .send({ publishAt: daysAhead(1) })
      .expect(404);
    await brand
      .post(`/api/seller/products/${missingProductId}/schedule`)
      .send({ publishAt: daysAhead(1) })
      .expect(404);
    await brand.delete(`/api/seller/products/${alienId}/schedule`).expect(404);
  });

  it('неактивный бренд не планирует публикацию — 412', async () => {
    const draft = await brand
      .post('/api/seller/products')
      .send({
        categoryId,
        slug: `e2e-schedule-suspended${suffix}`,
        title: 'Черновик приостановленного бренда',
        description: 'Проверка запрета планирования при приостановке.',
        materials: ['воск'],
        tags: [],
        imageUrls: [`https://example.com/${runId}-suspended.webp`],
        variants: [{ title: 'Основной', priceMinor: 80_000, stockQty: 2 }],
      })
      .expect(201);

    await prisma.shop.update({ where: { id: shopId }, data: { status: 'SUSPENDED' } });
    try {
      await brand
        .post(`/api/seller/products/${draft.body.id}/schedule`)
        .send({ publishAt: daysAhead(1) })
        .expect(412);
    } finally {
      await prisma.shop.update({ where: { id: shopId }, data: { status: 'ACTIVE' } });
    }
  });
});


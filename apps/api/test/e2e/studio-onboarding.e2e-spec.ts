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
const brandEmail = `e2e-onboarding-brand${suffix}@example.com`;
const adminEmail = `e2e-onboarding-admin${suffix}@example.com`;
const draftBrandEmail = `e2e-onboarding-draft${suffix}@example.com`;
const buyerEmail = `e2e-onboarding-buyer${suffix}@example.com`;
const nextVersion = `test-v2-${runId}`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let admin: Agent;
let draftBrand: Agent;
let buyer: Agent;
let shopId = '';
let draftShopId = '';
let categoryId = '';
let adminId = '';
const accountIds: string[] = [];

/** Полный payload мастера: 5 работ портфолио — минимум по PRODUCT_MAP §4.1. */
function fullPayload(category: string): Record<string, unknown> {
  return {
    contact: {
      name: 'Анна Мастерова',
      role: 'Основатель',
      email: brandEmail,
      phone: '+7 900 000-00-00',
    },
    brand: {
      name: 'Мастерская Анны',
      year: 2019,
      country: 'Россия',
      socialLinks: [],
      description: 'Керамика ручной работы небольшими партиями.',
      aesthetics: 'Тихая пластика, натуральные глазури',
    },
    legal: { entityType: 'IP', registrationData: 'ИНН 770000000000', country: 'Россия' },
    categories: {
      primary: [category],
      additional: [],
      priceFromMinor: 100_000,
      priceToMinor: 900_000,
    },
    portfolio: {
      works: Array.from({ length: 5 }, (_, index) => ({
        title: `Работа ${index + 1}`,
        materials: 'Глина, глазурь',
        technique: 'Ручная лепка',
        maker: 'Анна',
        mediaIds: [`media-${index + 1}`],
      })),
    },
    authorship: {
      statement: 'Все работы выполнены мной, права на фото принадлежат мне.',
      imageRightsConfirmed: true,
    },
    production: { where: 'Своя мастерская в Твери', kind: 'HANDMADE', capacityPerMonth: 40 },
    logistics: {
      shipFromCity: 'Тверь',
      deliveryZones: ['РФ'],
      carriers: ['СДЭК'],
      handlingDays: 3,
    },
    policies: { returnsStandard: true, sla: true },
    consents: { marketplaceRules: true, personalData: true },
  };
}

/** Чек-лист куратора: все критерии PASS. */
function checklist(): Record<string, string> {
  return {
    identity: 'PASS',
    authorship: 'PASS',
    imageRights: 'PASS',
    quality: 'PASS',
    assortment: 'PASS',
    categories: 'PASS',
    fulfillment: 'PASS',
    visualQuality: 'PASS',
  };
}

function stepStatus(body: { steps: { code: string; status: string }[] }, code: string): string {
  return body.steps.find((step) => step.code === code)?.status ?? 'MISSING';
}

describe('Этап 3.3: онбординг, KYC-порт, договор, go-live', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    // Подчистка после прерванного прогона: тестовые версии договора, бренды и аккаунты.
    await prisma.shop.deleteMany({ where: { slug: { startsWith: 'e2e-onboarding-' } } });
    await prisma.agreementDocument.deleteMany({ where: { version: { startsWith: 'test-v2-' } } });
    const stale = await prisma.account.findMany({
      where: { email: { startsWith: 'e2e-onboarding-' } },
      select: { id: true },
    });
    const staleIds = stale.map((row) => row.id);
    if (staleIds.length > 0) {
      await prisma.accountRole.deleteMany({ where: { accountId: { in: staleIds } } });
      await prisma.session.deleteMany({ where: { accountId: { in: staleIds } } });
      await prisma.profile.deleteMany({ where: { accountId: { in: staleIds } } });
      await prisma.account.deleteMany({ where: { id: { in: staleIds } } });
    }

    brand = request.agent(server);
    admin = request.agent(server);
    draftBrand = request.agent(server);
    buyer = request.agent(server);
    const brandId = (await registerUser(brand, brandEmail)).userId;
    adminId = (await registerUser(admin, adminEmail)).userId;
    const draftBrandId = (await registerUser(draftBrand, draftBrandEmail)).userId;
    const buyerId = (await registerUser(buyer, buyerEmail)).userId;
    accountIds.push(brandId, adminId, draftBrandId, buyerId);

    await prisma.accountRole.create({ data: { accountId: adminId, role: 'ADMIN' } });

    const category = await prisma.category.create({
      data: { slug: `onboarding${suffix}`, name: 'Керамика', path: `/onboarding${suffix}/` },
    });
    categoryId = category.id;

    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская Анны', slug: `e2e-onboarding-shop${suffix}`, city: 'Тверь' })
      .expect(201);
    shopId = shop.body.shop.id;

    const draft = await draftBrand
      .post('/api/shops')
      .send({ name: 'Мастерская Черновик', slug: `e2e-onboarding-draft${suffix}` })
      .expect(201);
    draftShopId = draft.body.shop.id;

    await brand
      .post('/api/shops/me/application/submit')
      .send({ payload: fullPayload(categoryId) })
      .expect(201);

    const application = await prisma.brandApplication.findFirstOrThrow({
      where: { shopId },
      orderBy: { createdAt: 'desc' },
    });
    await admin
      .post(`/api/admin/applications/${application.id}/decision`)
      .send({ action: 'APPROVE', reasonCode: 'MEETS_CRITERIA', checklist: checklist() })
      .expect(201);
  });

  afterAll(async () => {
    await prisma.product.deleteMany({ where: { shopId } });
    // Бренд удаляется первым: его принятие договора ссылается на документ (FK Restrict).
    await prisma.shop.deleteMany({ where: { id: { in: [shopId, draftShopId] } } });
    await prisma.agreementDocument.deleteMany({ where: { version: nextVersion } });
    await prisma.category.deleteMany({ where: { id: categoryId } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('чек-лист одобренного бренда: девять шагов, прогресс 0, блокеры — договор и KYC', async () => {
    const view = await brand.get('/api/studio/onboarding').expect(200);

    expect(view.body).toMatchObject({
      shopId,
      status: 'ACTIVE',
      progress: { done: 0, total: 9, percent: 0 },
      blockers: ['AGREEMENT', 'VERIFICATION'],
      canGoLive: false,
      goLiveRequestedAt: null,
      agreement: { currentVersion: 'v1', acceptedVersion: null, acceptedAt: null },
      verification: null,
    });
    expect(view.body.steps).toHaveLength(9);
    expect(view.body.steps[0]).toMatchObject({ code: 'AGREEMENT', status: 'PENDING' });
    expect(view.body.documents).toEqual([
      expect.objectContaining({ version: 'v1', isDraft: true, acceptedAt: null }),
    ]);
  });

  it('go-live без договора и KYC — 409 ONBOARDING_INCOMPLETE с перечнем шагов', async () => {
    const response = await brand.post('/api/studio/go-live').expect(409);

    expect(response.body.code).toBe('ONBOARDING_INCOMPLETE');
    expect(response.body.details.missing).toEqual(['AGREEMENT', 'VERIFICATION']);
    expect(response.body.details.openSteps).toContain('GO_LIVE');
  });

  it('принятие договора закрывает шаг AGREEMENT, неизвестная версия — 404', async () => {
    const unknown = await brand.post('/api/studio/documents/v999/accept').expect(404);
    expect(unknown.body.code).toBe('AGREEMENT_VERSION_NOT_FOUND');

    const accepted = await brand.post('/api/studio/documents/v1/accept').expect(201);
    expect(stepStatus(accepted.body, 'AGREEMENT')).toBe('DONE');
    expect(accepted.body.blockers).toEqual(['VERIFICATION']);
    expect(accepted.body.agreement.acceptedVersion).toBe('v1');
    expect(accepted.body.agreement.acceptedAt).not.toBeNull();
    expect(accepted.body.documents[0].acceptedAt).not.toBeNull();

    const repeated = await brand.post('/api/studio/documents/v1/accept').expect(201);
    expect(repeated.body.agreement.acceptedAt).toBe(accepted.body.agreement.acceptedAt);
  });

  it('fake-KYC в auto-режиме: старт сразу даёт VERIFIED и снимает блокеры', async () => {
    const started = await brand.post('/api/studio/verification/start').expect(201);

    expect(started.body.verification).toMatchObject({
      status: 'VERIFIED',
      provider: 'fake',
      mode: 'auto',
      providerReference: `fake-verification-${shopId}`,
    });
    expect(started.body.verification.documents).toEqual([
      expect.objectContaining({ code: 'IDENTITY', status: 'ACCEPTED' }),
      expect.objectContaining({ code: 'BUSINESS', status: 'ACCEPTED' }),
    ]);
    expect(stepStatus(started.body, 'VERIFICATION')).toBe('DONE');
    expect(started.body.blockers).toEqual([]);
    expect(started.body.canGoLive).toBe(true);

    const repeated = await brand.post('/api/studio/verification/start').expect(201);
    expect(repeated.body.verification.startedAt).toBe(started.body.verification.startedAt);

    const withAction = await brand
      .post('/api/studio/verification/refresh')
      .send({ action: 'approve' })
      .expect(409);
    expect(withAction.body.code).toBe('VERIFICATION_NOT_REQUIRED');
  });

  it('go-live после договора и KYC: шаг GO_LIVE закрыт, повтор идемпотентен', async () => {
    const live = await brand.post('/api/studio/go-live').expect(201);

    expect(stepStatus(live.body, 'GO_LIVE')).toBe('DONE');
    expect(live.body.goLiveRequestedAt).not.toBeNull();
    expect(live.body.canGoLive).toBe(false);

    const repeated = await brand.post('/api/studio/go-live').expect(201);
    expect(repeated.body.goLiveRequestedAt).toBe(live.body.goLiveRequestedAt);
  });

  it('новая версия договора возвращает требование, её принятие снимает', async () => {
    await prisma.agreementDocument.create({
      data: {
        version: nextVersion,
        title: 'Договор продавца ARTIMA (редакция 2)',
        body: 'ПРОЕКТ, ТРЕБУЕТ ЮРИДИЧЕСКОГО УТВЕРЖДЕНИЯ (D-03). Новая редакция договора.',
        isDraft: true,
        isActive: true,
        publishedAt: new Date(Date.now() + 1000),
      },
    });

    const afterPublish = await brand.get('/api/studio/onboarding').expect(200);
    expect(afterPublish.body.agreement.currentVersion).toBe(nextVersion);
    expect(afterPublish.body.agreement.acceptedVersion).toBeNull();
    expect(stepStatus(afterPublish.body, 'AGREEMENT')).toBe('PENDING');
    expect(afterPublish.body.blockers).toEqual(['AGREEMENT']);
    expect(afterPublish.body.canGoLive).toBe(false);

    const blocked = await brand.post('/api/studio/go-live').expect(409);
    expect(blocked.body.details.missing).toEqual(['AGREEMENT']);

    const accepted = await brand.post(`/api/studio/documents/${nextVersion}/accept`).expect(201);
    expect(stepStatus(accepted.body, 'AGREEMENT')).toBe('DONE');
    expect(accepted.body.blockers).toEqual([]);
    expect(accepted.body.agreement.acceptedVersion).toBe(nextVersion);

    const live = await brand.post('/api/studio/go-live').expect(201);
    expect(stepStatus(live.body, 'GO_LIVE')).toBe('DONE');
  });

  it('шаги из данных бренда: Brand Space, доставка, политики и три товара', async () => {
    await brand
      .patch('/api/shops/me')
      .send({
        story: 'Мастерская работает с 2019 года, лепим вручную небольшими партиями.',
        logoUrl: 'https://media.test/logo.png',
        coverUrl: 'https://media.test/cover.png',
        pickupAddress: 'Тверь, улица Мастеров, 1',
        returnPolicy: 'Возврат в течение 14 дней, если товар не был в использовании.',
        productionTerms: 'Изготовление на заказ занимает от 5 до 10 рабочих дней.',
      })
      .expect(200);

    await prisma.product.createMany({
      data: [1, 2, 3].map((index) => ({
        shopId,
        categoryId,
        slug: `onboarding-product-${index}${suffix}`,
        title: `Товар ${index}`,
        description: 'Описание товара для онбординга бренда.',
        materials: ['Глина'],
        tags: [],
        imageUrls: ['https://media.test/product.jpg'],
        status: 'PUBLISHED' as const,
        publishedAt: new Date(),
        priceFromMinor: 100_000,
      })),
    });

    const view = await brand.get('/api/studio/onboarding').expect(200);
    expect(stepStatus(view.body, 'BRAND_SPACE')).toBe('DONE');
    expect(stepStatus(view.body, 'DELIVERY')).toBe('DONE');
    expect(stepStatus(view.body, 'POLICIES')).toBe('DONE');
    expect(stepStatus(view.body, 'PRODUCTS')).toBe('DONE');
    // Выплаты (этап 9.3) и 2FA (этап 3.5) ещё не реализованы — шаги ждут.
    expect(stepStatus(view.body, 'PAYOUTS')).toBe('PENDING');
    expect(stepStatus(view.body, 'TWO_FACTOR')).toBe('PENDING');
    expect(view.body.progress).toEqual({ done: 7, total: 9, percent: 78 });

    const brand360 = await admin.get(`/api/admin/brands/${shopId}`).expect(200);
    expect(brand360.body.onboarding.steps).toEqual(view.body.steps);
  });

  it('онбординг доступен только одобренному бренду с ролью SELLER', async () => {
    const notApproved = await draftBrand.get('/api/studio/onboarding').expect(404);
    expect(notApproved.body.code).toBe('ONBOARDING_NOT_STARTED');

    const noRole = await buyer.get('/api/studio/onboarding').expect(403);
    expect(noRole.body.code).toBe('ROLE_REQUIRED');
  });
});

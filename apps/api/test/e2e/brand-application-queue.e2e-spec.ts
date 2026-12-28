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
const brandEmail = `e2e-queue-brand${suffix}@example.com`;
const secondBrandEmail = `e2e-queue-brand2${suffix}@example.com`;
const adminEmail = `e2e-queue-admin${suffix}@example.com`;
const moderatorEmail = `e2e-queue-moderator${suffix}@example.com`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let secondBrand: Agent;
let admin: Agent;
let moderator: Agent;
let shopId = '';
let secondShopId = '';
let brandId = '';
let secondBrandId = '';
let adminId = '';
let moderatorId = '';
let riskCategoryId = '';
let plainCategoryId = '';
const accountIds: string[] = [];
const categoryIds: string[] = [];

/** Полный payload мастера: 5 работ портфолио — минимум по PRODUCT_MAP §4.1. */
function fullPayload(categoryIdsValue: readonly string[]): Record<string, unknown> {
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
      primary: [categoryIdsValue[0]],
      additional: categoryIdsValue.slice(1),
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

/** Чек-лист куратора: все критерии PASS, кроме переданных. */
function checklist(overrides: Record<string, 'PASS' | 'FAIL'> = {}): Record<string, string> {
  return {
    identity: 'PASS',
    authorship: 'PASS',
    imageRights: 'PASS',
    quality: 'PASS',
    assortment: 'PASS',
    categories: 'PASS',
    fulfillment: 'PASS',
    visualQuality: 'PASS',
    ...overrides,
  };
}

async function outboxEmails(
  recipientUserId: string,
): Promise<{ templateCode: string; data: Record<string, string> }[]> {
  const rows = await prisma.notificationOutbox.findMany({
    where: { recipientUserId, templateCode: 'application.decision' },
    orderBy: { createdAt: 'asc' },
  });
  return rows.map((row) => ({
    templateCode: row.templateCode,
    data: row.data as Record<string, string>,
  }));
}

/** Активная или последняя заявка бренда: id нужен для маршрутов решения. */
async function applicationOf(shopIdValue: string): Promise<{ id: string; stage: string }> {
  const row = await prisma.brandApplication.findFirst({
    where: { shopId: shopIdValue },
    orderBy: { createdAt: 'desc' },
  });
  if (!row) {
    throw new Error(`У бренда ${shopIdValue} нет заявки`);
  }
  return { id: row.id, stage: row.stage };
}

describe('Этап 3.2: очередь заявок, чек-лист, Brand 360', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    brand = request.agent(server);
    secondBrand = request.agent(server);
    admin = request.agent(server);
    moderator = request.agent(server);
    brandId = (await registerUser(brand, brandEmail)).userId;
    secondBrandId = (await registerUser(secondBrand, secondBrandEmail)).userId;
    adminId = (await registerUser(admin, adminEmail)).userId;
    moderatorId = (await registerUser(moderator, moderatorEmail)).userId;
    accountIds.push(brandId, secondBrandId, adminId, moderatorId);

    await prisma.accountRole.createMany({
      data: [
        { accountId: adminId, role: 'ADMIN' },
        { accountId: moderatorId, role: 'MODERATOR' },
      ],
    });

    // Риск-категория из `MODERATION_RISK_CATEGORY_SLUGS` и обычная категория.
    const risk = await prisma.category.upsert({
      where: { slug: 'ukrasheniya' },
      update: {},
      create: { slug: 'ukrasheniya', name: 'Украшения', path: '/ukrasheniya/' },
    });
    const plain = await prisma.category.create({
      data: { slug: `keramika${suffix}`, name: 'Керамика', path: `/keramika${suffix}/` },
    });
    riskCategoryId = risk.id;
    plainCategoryId = plain.id;
    categoryIds.push(risk.id, plain.id);

    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская Анны', slug: `e2e-queue-shop${suffix}`, city: 'Тверь' })
      .expect(201);
    shopId = shop.body.shop.id;

    const second = await secondBrand
      .post('/api/shops')
      .send({ name: 'Мастерская Бориса', slug: `e2e-queue-shop2${suffix}`, city: 'Тула' })
      .expect(201);
    secondShopId = second.body.shop.id;

    await brand
      .post('/api/shops/me/application/submit')
      .send({ payload: fullPayload([plainCategoryId, riskCategoryId]) })
      .expect(201);
    await secondBrand
      .post('/api/shops/me/application/submit')
      .send({ payload: fullPayload([plainCategoryId]) })
      .expect(201);
  });

  afterAll(async () => {
    await prisma.notificationOutbox.deleteMany({ where: { recipientUserId: { in: accountIds } } });
    await prisma.brandNote.deleteMany({ where: { shopId: { in: [shopId, secondShopId] } } });
    await prisma.onboardingChecklist.deleteMany({
      where: { shopId: { in: [shopId, secondShopId] } },
    });
    await prisma.applicationMessage.deleteMany({
      where: { application: { shopId: { in: [shopId, secondShopId] } } },
    });
    await prisma.brandApplication.deleteMany({ where: { shopId: { in: [shopId, secondShopId] } } });
    await prisma.shopModerationEvent.deleteMany({
      where: { shopId: { in: [shopId, secondShopId] } },
    });
    await prisma.shop.deleteMany({ where: { id: { in: [shopId, secondShopId] } } });
    await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });


  it('очередь заявок: фильтры stage/risk/curator, категории и риск-флаги', async () => {
    const queue = await admin.get('/api/admin/applications').expect(200);
    const risky = queue.body.find((item: { shop: { id: string } }) => item.shop.id === shopId);
    expect(risky).toMatchObject({
      application: { stage: 'SUBMITTED', brandName: 'Мастерская Анны' },
      owner: { userId: brandId, email: brandEmail },
      curator: null,
      risk: 'HIGH',
      riskFlags: ['RISK_CATEGORY'],
    });
    expect(risky.categories).toEqual(
      expect.arrayContaining([
        { id: plainCategoryId, name: 'Керамика', slug: `keramika${suffix}`, risky: false },
        { id: riskCategoryId, name: 'Украшения', slug: 'ukrasheniya', risky: true },
      ]),
    );

    const plain = queue.body.find(
      (item: { shop: { id: string } }) => item.shop.id === secondShopId,
    );
    expect(plain).toMatchObject({ risk: 'LOW', riskFlags: [] });

    const high = await admin.get('/api/admin/applications?risk=HIGH').expect(200);
    expect(high.body.map((item: { shop: { id: string } }) => item.shop.id)).toEqual([shopId]);

    const low = await admin.get('/api/admin/applications?risk=LOW').expect(200);
    expect(low.body.map((item: { shop: { id: string } }) => item.shop.id)).toEqual([secondShopId]);

    const approved = await admin.get('/api/admin/applications?stage=APPROVED').expect(200);
    expect(approved.body).toEqual([]);

    const unassigned = await admin.get('/api/admin/applications?curator=none').expect(200);
    expect(unassigned.body).toHaveLength(2);

    const mine = await admin.get('/api/admin/applications?curator=me').expect(200);
    expect(mine.body).toEqual([]);

    const forbidden = await brand.get('/api/admin/applications').expect(403);
    expect(forbidden.body.code).toBe('ROLE_REQUIRED');
  });

  it('словарь причин решения: коды, подписи и действие', async () => {
    const reasons = await admin.get('/api/admin/applications/reasons').expect(200);
    expect(reasons.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'MEETS_CRITERIA', action: 'APPROVE' }),
        expect.objectContaining({ code: 'ASSORTMENT_MISMATCH', action: 'REJECT' }),
        expect.objectContaining({ code: 'OTHER', action: null }),
      ]),
    );
  });

  it('назначение куратора: взятие в работу, переназначение и ошибки', async () => {
    const application = await applicationOf(shopId);

    const taken = await admin
      .post(`/api/admin/applications/${application.id}/assign`)
      .send({})
      .expect(201);
    expect(taken.body).toMatchObject({
      application: { stage: 'IN_REVIEW', curatorUserId: adminId },
      curator: { userId: adminId, email: adminEmail },
    });

    const mine = await admin.get('/api/admin/applications?curator=me').expect(200);
    expect(mine.body.map((item: { application: { id: string } }) => item.application.id)).toEqual([
      application.id,
    ]);

    const reassigned = await admin
      .post(`/api/admin/applications/${application.id}/assign`)
      .send({ curatorUserId: moderatorId })
      .expect(201);
    expect(reassigned.body).toMatchObject({
      application: { stage: 'IN_REVIEW', curatorUserId: moderatorId },
      curator: { userId: moderatorId, email: moderatorEmail },
    });

    const notStaff = await admin
      .post(`/api/admin/applications/${application.id}/assign`)
      .send({ curatorUserId: brandId })
      .expect(422);
    expect(notStaff.body.code).toBe('ASSIGNEE_NOT_STAFF');

    const unknown = await admin
      .post(`/api/admin/applications/${application.id}/assign`)
      .send({ curatorUserId: 'missing-user' })
      .expect(404);
    expect(unknown.body.code).toBe('ACCOUNT_NOT_FOUND');

    const missing = await admin.post('/api/admin/applications/missing/assign').send({}).expect(404);
    expect(missing.body.code).toBe('APPLICATION_NOT_FOUND');
  });


  it('решение без чек-листа, с провалом и без причины отклоняется', async () => {
    const application = await applicationOf(shopId);
    const url = `/api/admin/applications/${application.id}/decision`;

    const noChecklist = await admin
      .post(url)
      .send({ action: 'APPROVE', reasonCode: 'MEETS_CRITERIA' })
      .expect(422);
    expect(noChecklist.body.code).toBe('CHECKLIST_INCOMPLETE');
    expect(noChecklist.body.details.missing).toHaveLength(8);

    const blocked = await admin
      .post(url)
      .send({
        action: 'APPROVE',
        reasonCode: 'MEETS_CRITERIA',
        checklist: checklist({ quality: 'FAIL' }),
      })
      .expect(422);
    expect(blocked.body.code).toBe('CHECKLIST_BLOCKED');
    expect(blocked.body.details.criteria).toEqual(['quality']);

    const noReason = await admin
      .post(url)
      .send({ action: 'APPROVE', checklist: checklist() })
      .expect(422);
    expect(noReason.body.code).toBe('MODERATION_REASON_REQUIRED');

    const unknownReason = await admin
      .post(url)
      .send({ action: 'APPROVE', reasonCode: 'NOPE', checklist: checklist() })
      .expect(422);
    expect(unknownReason.body.code).toBe('APPLICATION_REASON_UNKNOWN');

    const wrongAction = await admin
      .post(url)
      .send({ action: 'APPROVE', reasonCode: 'ASSORTMENT_MISMATCH', checklist: checklist() })
      .expect(422);
    expect(wrongAction.body.code).toBe('APPLICATION_REASON_UNKNOWN');

    const noMessage = await admin
      .post(url)
      .send({
        action: 'REJECT',
        reasonCode: 'ASSORTMENT_MISMATCH',
        checklist: checklist({ assortment: 'FAIL' }),
      })
      .expect(422);
    expect(noMessage.body.code).toBe('MODERATION_MESSAGE_REQUIRED');

    const stillInReview = await applicationOf(shopId);
    expect(stillInReview.stage).toBe('IN_REVIEW');
  });

  it('отказ: причина и чек-лист в истории, публичное сообщение и письмо в outbox', async () => {
    const application = await applicationOf(shopId);
    const rejected = await admin
      .post(`/api/admin/applications/${application.id}/decision`)
      .send({
        action: 'REJECT',
        reasonCode: 'ASSORTMENT_MISMATCH',
        internalReason: 'ассортимент не по профилю площадки',
        publicMessage: 'К сожалению, ассортимент не подходит площадке сейчас.',
        reapplyAfterDays: 30,
        checklist: checklist({ assortment: 'FAIL' }),
      })
      .expect(201);

    expect(rejected.body.shop.status).toBe('REJECTED');
    expect(rejected.body.application).toMatchObject({
      stage: 'REJECTED',
      reviewMessage: 'К сожалению, ассортимент не подходит площадке сейчас.',
    });
    expect(rejected.body.events.at(-1)).toMatchObject({
      action: 'REJECT',
      reasonCode: 'ASSORTMENT_MISMATCH',
      internalReason: 'ассортимент не по профилю площадки',
      publicMessage: 'К сожалению, ассортимент не подходит площадке сейчас.',
      checklist: checklist({ assortment: 'FAIL' }),
    });

    const emails = await outboxEmails(brandId);
    expect(emails).toHaveLength(1);
    expect(emails[0]?.data).toMatchObject({
      brandName: 'Мастерская Анны',
      decisionTitle: 'Заявка отклонена',
      publicMessage: 'К сожалению, ассортимент не подходит площадке сейчас.',
      link: '/seller',
    });

    const queue = await admin.get('/api/admin/applications?stage=REJECTED').expect(200);
    expect(queue.body.map((item: { shop: { id: string } }) => item.shop.id)).toEqual([shopId]);
  });


  it('одобрение: бренд активен, онбординг-чек-лист создан, письмо в outbox', async () => {
    const application = await applicationOf(secondShopId);
    const approved = await admin
      .post(`/api/admin/applications/${application.id}/decision`)
      .send({
        action: 'APPROVE',
        reasonCode: 'MEETS_CRITERIA',
        checklist: checklist({ visualQuality: 'FAIL' }),
      })
      .expect(201);

    expect(approved.body.shop.status).toBe('ACTIVE');
    expect(approved.body.application.stage).toBe('APPROVED');
    expect(approved.body.events.at(-1)).toMatchObject({
      action: 'APPROVE',
      reasonCode: 'MEETS_CRITERIA',
      checklist: checklist({ visualQuality: 'FAIL' }),
    });

    const brand360 = await admin.get(`/api/admin/brands/${secondShopId}`).expect(200);
    expect(brand360.body.onboarding.steps).toHaveLength(9);
    expect(brand360.body.onboarding.steps[0]).toMatchObject({
      code: 'AGREEMENT',
      status: 'PENDING',
    });

    const emails = await outboxEmails(secondBrandId);
    expect(emails).toHaveLength(1);
    expect(emails[0]?.data).toMatchObject({
      brandName: 'Мастерская Анны',
      decisionTitle: 'Заявка одобрена',
      link: '/seller',
    });
  });

  it('Brand 360: профиль, заявка, товары, заказы, решения и заметки staff', async () => {
    const view = await admin.get(`/api/admin/brands/${shopId}`).expect(200);
    expect(view.body).toMatchObject({
      shop: { id: shopId, status: 'REJECTED' },
      owner: { userId: brandId, email: brandEmail },
      application: { stage: 'REJECTED' },
      onboarding: null,
      products: { total: 0, published: 0, draft: 0, archived: 0, hidden: 0 },
      orders: { total: 0, paid: 0, gmvMinor: 0, lastOrderAt: null },
      notes: [],
    });
    expect(view.body.decisions.map((event: { action: string }) => event.action)).toEqual([
      'SUBMIT',
      'REJECT',
    ]);

    const note = await admin
      .post(`/api/admin/brands/${shopId}/notes`)
      .send({ body: 'Повторная подача после доработки ассортимента' })
      .expect(201);
    expect(note.body).toMatchObject({
      shopId,
      authorUserId: adminId,
      body: 'Повторная подача после доработки ассортимента',
    });

    const withNote = await moderator.get(`/api/admin/brands/${shopId}`).expect(200);
    expect(withNote.body.notes).toHaveLength(1);

    const empty = await admin
      .post(`/api/admin/brands/${shopId}/notes`)
      .send({ body: '   ' })
      .expect(422);
    expect(empty.body.code).toBe('VALIDATION_ERROR');

    const unknown = await admin.get('/api/admin/brands/missing').expect(404);
    expect(unknown.body.code).toBe('SHOP_NOT_FOUND');

    const forbidden = await brand.get(`/api/admin/brands/${shopId}`).expect(403);
    expect(forbidden.body.code).toBe('ROLE_REQUIRED');
  });
});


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
const shopSlug = `e2e-app-shop${suffix}`;
const brandEmail = `e2e-app-owner${suffix}@example.com`;
const adminEmail = `e2e-app-admin${suffix}@example.com`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let admin: Agent;
let shopId = '';
let brandId = '';
let adminId = '';
const accountIds: string[] = [];

/** Полный payload мастера: 5 работ портфолио — минимум по PRODUCT_MAP §4.1. */
function fullPayload(): Record<string, unknown> {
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
      primary: ['cat-1'],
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

function decide(shopIdValue: string, body: Record<string, unknown>) {
  return admin.post(`/api/admin/shops/${shopIdValue}/decision`).send(body);
}

/** Ссылка из письма о приёме заявки: воркер в тестах выключен, строка ждёт в outbox. */
async function outboxLink(): Promise<string> {
  const rows = await prisma.notificationOutbox.findMany({
    where: { recipientUserId: brandId, templateCode: 'application.submitted' },
    orderBy: { createdAt: 'desc' },
  });
  const data = rows[0]?.data as { link?: string } | undefined;
  return data?.link ?? '';
}

describe('Этап 3.1: заявка бренда v2 и машина состояний', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    brand = request.agent(server);
    admin = request.agent(server);
    brandId = (await registerUser(brand, brandEmail)).userId;
    adminId = (await registerUser(admin, adminEmail)).userId;
    accountIds.push(brandId, adminId);

    await prisma.accountRole.create({ data: { accountId: adminId, role: 'ADMIN' } });

    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская Анны', slug: shopSlug, city: 'Тверь' })
      .expect(201);
    shopId = shop.body.shop.id;
  });

  afterAll(async () => {
    await prisma.notificationOutbox.deleteMany({ where: { recipientUserId: { in: accountIds } } });
    await prisma.applicationMessage.deleteMany({ where: { application: { shopId } } });
    await prisma.brandApplication.deleteMany({ where: { shopId } });
    await prisma.shopModerationEvent.deleteMany({ where: { shopId } });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('автосохранение черновика: PUT сохраняет частичный payload и возвращает его в GET', async () => {
    const empty = await brand.get('/api/shops/me/application').expect(200);
    expect(empty.body).toEqual({ status: 'DRAFT', application: null });

    const saved = await brand
      .put('/api/shops/me/application/draft')
      .send({ payload: { contact: { name: 'Анна Мастерова' } } })
      .expect(200);
    expect(saved.body).toMatchObject({
      shopId,
      stage: 'DRAFT',
      draftPayload: { contact: { name: 'Анна Мастерова' } },
      messages: [],
    });

    const mine = await brand.get('/api/shops/me/application').expect(200);
    expect(mine.body).toMatchObject({
      status: 'DRAFT',
      application: { id: saved.body.id, stage: 'DRAFT' },
    });
  });

  it('неполная заявка не подаётся: 422 APPLICATION_INCOMPLETE со списком полей', async () => {
    const incomplete = await brand
      .post('/api/shops/me/application/submit')
      .send({ payload: { contact: { name: 'Анна Мастерова' } } })
      .expect(422);
    expect(incomplete.body.code).toBe('APPLICATION_INCOMPLETE');
    expect(incomplete.body.details.missing).toContain('brand');
    expect(incomplete.body.details.missing).toContain('portfolio');

    const mine = await brand.get('/api/shops/me/application').expect(200);
    expect(mine.body.application.stage).toBe('DRAFT');
  });

  it('подача: стадия SUBMITTED, бренд на проверке, письмо со ссылкой на публичный статус', async () => {
    const submitted = await brand
      .post('/api/shops/me/application/submit')
      .send({ payload: fullPayload() })
      .expect(201);
    expect(submitted.body).toMatchObject({
      status: 'PENDING_REVIEW',
      application: {
        stage: 'SUBMITTED',
        brandName: 'Мастерская Анны',
        contactEmail: brandEmail,
        categoryIds: ['cat-1'],
        priceFromMinor: 100_000,
        priceToMinor: 900_000,
        reviewMessage: null,
      },
    });
    expect(submitted.body.application.publicTokenHash).toMatch(/^[0-9a-f]{64}$/);

    const mine = await brand.get('/api/shops/me').expect(200);
    expect(mine.body.status).toBe('PENDING_REVIEW');

    const link = await outboxLink();
    expect(link).toMatch(/^\/for-brands\/application\/[\w-]{20,}$/);

    const token = link.split('/').pop() ?? '';
    const publicView = await request(server).get(`/api/applications/${token}`).expect(200);
    expect(publicView.body).toMatchObject({
      stage: 'SUBMITTED',
      brandName: 'Мастерская Анны',
      reviewMessage: null,
    });
    expect(publicView.body).not.toHaveProperty('publicTokenHash');
    expect(publicView.body).not.toHaveProperty('contactEmail');

    const again = await brand
      .post('/api/shops/me/application/submit')
      .send({ payload: fullPayload() })
      .expect(409);
    expect(again.body.code).toBe('APPLICATION_ALREADY_SUBMITTED');

    const draft = await brand
      .put('/api/shops/me/application/draft')
      .send({ payload: { contact: { name: 'Анна' } } })
      .expect(409);
    expect(draft.body.code).toBe('APPLICATION_ALREADY_SUBMITTED');
  });

  it('переписка: сообщение заявителя видно в кабинете и по публичной ссылке', async () => {
    const message = await brand
      .post('/api/shops/me/application/messages')
      .send({ body: 'Готовы прислать дополнительные фото' })
      .expect(201);
    expect(message.body).toMatchObject({
      authorRole: 'APPLICANT',
      authorUserId: brandId,
      body: 'Готовы прислать дополнительные фото',
    });

    const token = (await outboxLink()).split('/').pop() ?? '';
    const publicView = await request(server).get(`/api/applications/${token}`).expect(200);
    expect(publicView.body.messages).toHaveLength(1);
    expect(publicView.body.messages[0]).toMatchObject({ authorRole: 'APPLICANT' });
  });

  it('запрос уточнений: стадия CHANGES_REQUESTED, сообщение куратора и повторная подача', async () => {
    const changes = await decide(shopId, {
      action: 'REQUEST_CHANGES',
      internalReason: 'мало информации о производстве',
      publicMessage: 'Опишите, пожалуйста, производство подробнее.',
    }).expect(201);
    expect(changes.body.shop.status).toBe('CHANGES_REQUESTED');
    expect(changes.body.application).toMatchObject({
      stage: 'CHANGES_REQUESTED',
      reviewMessage: 'Опишите, пожалуйста, производство подробнее.',
    });
    expect(changes.body.application.messages.at(-1)).toMatchObject({
      authorRole: 'CURATOR',
      authorUserId: adminId,
      body: 'Опишите, пожалуйста, производство подробнее.',
    });

    const draft = await brand
      .put('/api/shops/me/application/draft')
      .send({ payload: fullPayload() })
      .expect(200);
    expect(draft.body.stage).toBe('CHANGES_REQUESTED');

    const resubmitted = await brand.post('/api/shops/me/application/submit').expect(201);
    expect(resubmitted.body).toMatchObject({
      status: 'PENDING_REVIEW',
      application: { stage: 'IN_REVIEW', reviewMessage: null },
    });
  });

  it('отказ: срок повторной подачи, ранняя подача — 409, после срока — новая заявка', async () => {
    const rejected = await decide(shopId, {
      action: 'REJECT',
      internalReason: 'не подходит ассортимент',
      publicMessage: 'К сожалению, не можем принять бренд сейчас.',
      reapplyAfterDays: 30,
    }).expect(201);
    expect(rejected.body.shop.status).toBe('REJECTED');
    expect(rejected.body.application).toMatchObject({
      stage: 'REJECTED',
      reviewMessage: 'К сожалению, не можем принять бренд сейчас.',
    });
    const reapplyAfter = new Date(rejected.body.application.reapplyAfter as string);
    const decisionAt = new Date(rejected.body.application.decisionAt as string);
    expect(Math.round((reapplyAfter.getTime() - decisionAt.getTime()) / 86_400_000)).toBe(30);

    const early = await brand
      .put('/api/shops/me/application/draft')
      .send({ payload: fullPayload() })
      .expect(409);
    expect(early.body.code).toBe('REAPPLY_TOO_EARLY');
    expect(early.body.details.reapplyAfter).toBe(reapplyAfter.toISOString());

    const earlySubmit = await brand
      .post('/api/shops/me/application/submit')
      .send({ payload: fullPayload() })
      .expect(409);
    expect(earlySubmit.body.code).toBe('REAPPLY_TOO_EARLY');

    // Срок истёк: история сохраняется, создаётся новая заявка.
    await prisma.brandApplication.update({
      where: { id: rejected.body.application.id as string },
      data: { reapplyAfter: new Date(Date.now() - 60_000) },
    });

    const fresh = await brand
      .post('/api/shops/me/application/submit')
      .send({ payload: fullPayload() })
      .expect(201);
    expect(fresh.body.application.id).not.toBe(rejected.body.application.id);
    expect(fresh.body.application.stage).toBe('SUBMITTED');
    expect(fresh.body.status).toBe('PENDING_REVIEW');

    const history = await prisma.brandApplication.findMany({ where: { shopId } });
    expect(history).toHaveLength(2);
  });

  it('отзыв заявки возвращает бренд в черновик', async () => {
    const withdrawn = await brand.post('/api/shops/me/application/withdraw').expect(201);
    expect(withdrawn.body.stage).toBe('WITHDRAWN');
    expect(withdrawn.body.messages.at(-1)).toMatchObject({ authorRole: 'SYSTEM' });

    const mine = await brand.get('/api/shops/me').expect(200);
    expect(mine.body.status).toBe('DRAFT');

    const message = await brand
      .post('/api/shops/me/application/messages')
      .send({ body: 'Вопрос после отзыва' })
      .expect(404);
    expect(message.body.code).toBe('APPLICATION_NOT_FOUND');
  });

  it('неизвестный токен публичного статуса — 404 APPLICATION_TOKEN_INVALID', async () => {
    const missing = await request(server).get('/api/applications/unknown-token').expect(404);
    expect(missing.body.code).toBe('APPLICATION_TOKEN_INVALID');
  });
});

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
const brandEmail = `e2e-kyc-manual${suffix}@example.com`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let brand: Agent;
let shopId = '';
let accountId = '';
const previousMode = process.env.VERIFICATION_FAKE_MODE;

function stepStatus(body: { steps: { code: string; status: string }[] }, code: string): string {
  return body.steps.find((step) => step.code === code)?.status ?? 'MISSING';
}

describe('Этап 3.3: fake-KYC в ручном режиме (ST-03)', () => {
  beforeAll(async () => {
    process.env.VERIFICATION_FAKE_MODE = 'manual';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    // Подчистка после прерванного прогона: бренд и аккаунт этого файла.
    await prisma.shop.deleteMany({ where: { slug: { startsWith: 'e2e-kyc-manual' } } });
    const stale = await prisma.account.findMany({
      where: { email: { startsWith: 'e2e-kyc-manual' } },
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
    accountId = (await registerUser(brand, brandEmail)).userId;

    const shop = await brand
      .post('/api/shops')
      .send({ name: 'Мастерская Ручной KYC', slug: `e2e-kyc-manual${suffix}`, city: 'Тула' })
      .expect(201);
    shopId = shop.body.shop.id;
    // Бренд одобрен до этапа 3.2: чек-листа ещё нет, онбординг создаёт его сам.
    await approveShop(app, shopId);
  });

  afterAll(async () => {
    if (previousMode === undefined) {
      delete process.env.VERIFICATION_FAKE_MODE;
    } else {
      process.env.VERIFICATION_FAKE_MODE = previousMode;
    }
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.session.deleteMany({ where: { accountId } });
    await prisma.profile.deleteMany({ where: { accountId } });
    await prisma.account.deleteMany({ where: { id: accountId } });
    await app?.close();
  });

  it('чек-лист создаётся при первом открытии онбординга активного бренда', async () => {
    const view = await brand.get('/api/studio/onboarding').expect(200);

    expect(view.body.steps).toHaveLength(9);
    expect(view.body.blockers).toEqual(['AGREEMENT', 'VERIFICATION']);
    expect(view.body.verification).toBeNull();
  });

  it('refresh без старта проверки — 404 VERIFICATION_NOT_STARTED', async () => {
    const response = await brand.post('/api/studio/verification/refresh').send({}).expect(404);
    expect(response.body.code).toBe('VERIFICATION_NOT_STARTED');
  });

  it('старт в manual-режиме оставляет PENDING и требует документы', async () => {
    const started = await brand.post('/api/studio/verification/start').expect(201);

    expect(started.body.verification).toMatchObject({
      status: 'PENDING',
      provider: 'fake',
      mode: 'manual',
      reviewedAt: null,
    });
    expect(started.body.verification.documents).toEqual([
      expect.objectContaining({ code: 'IDENTITY', status: 'REQUIRED' }),
      expect.objectContaining({ code: 'BUSINESS', status: 'REQUIRED' }),
    ]);
    expect(stepStatus(started.body, 'VERIFICATION')).toBe('PENDING');
    expect(started.body.blockers).toEqual(['AGREEMENT', 'VERIFICATION']);

    const refreshed = await brand.post('/api/studio/verification/refresh').send({}).expect(201);
    expect(refreshed.body.verification.status).toBe('PENDING');
  });

  it('решение провайдера: отказ, затем подтверждение — статус VERIFIED', async () => {
    const declined = await brand
      .post('/api/studio/verification/refresh')
      .send({ action: 'decline' })
      .expect(201);
    expect(declined.body.verification.status).toBe('REJECTED');
    expect(declined.body.verification.documents[0].status).toBe('REJECTED');
    expect(stepStatus(declined.body, 'VERIFICATION')).toBe('PENDING');

    const approved = await brand
      .post('/api/studio/verification/refresh')
      .send({ action: 'approve' })
      .expect(201);
    expect(approved.body.verification.status).toBe('VERIFIED');
    expect(approved.body.verification.reviewedAt).not.toBeNull();
    expect(approved.body.verification.documents[0].status).toBe('ACCEPTED');
    expect(stepStatus(approved.body, 'VERIFICATION')).toBe('DONE');
    expect(approved.body.blockers).toEqual(['AGREEMENT']);

    const repeated = await brand.post('/api/studio/verification/start').expect(201);
    expect(repeated.body.verification.status).toBe('VERIFIED');
  });
});

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { totpCode, totpStep } from '../../src/modules/identity/domain/totp.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { APP_CONFIG, loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { enableCsrf, registerUser, TEST_PASSWORD } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const buyerEmail = `e2e-mfa-buyer${suffix}@example.com`;
const adminEmail = `e2e-mfa-admin${suffix}@example.com`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
const accountIds: string[] = [];
let buyer: Agent;
let buyerId = '';
let buyerSecret = '';
let buyerRecoveryCodes: string[] = [];

/** Требование 2FA включается флагом `MFA_ENFORCED_ROLES` (D-16): в спеке он свой. */
function mfaConfig() {
  return {
    ...loadConfig(),
    MFA_ENFORCED_ROLES: ['ADMIN', 'MODERATOR', 'EDITOR', 'SHOP_OWNER', 'SHOP_FINANCE'],
  };
}

function currentCode(secret: string): string {
  return totpCode(secret, totpStep());
}

/** Резервные коды и события 2FA аккаунта — из БД, а не из ответа API. */
async function mfaRows(accountId: string) {
  const [codes, events] = await Promise.all([
    prisma.recoveryCode.findMany({
      where: { accountId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
    prisma.mfaEvent.findMany({
      where: { accountId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    }),
  ]);
  return { codes, events: events.map((event) => event.type) };
}

describe('Этап 3.5: 2FA аккаунта и требование для staff', () => {
  beforeAll(async () => {
    const config = mfaConfig();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(APP_CONFIG)
      .useValue(config)
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app, config);
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    // Подчистка после прерванного прогона: аккаунты теста и их 2FA-строки уходят каскадом.
    const stale = await prisma.account.findMany({
      where: { email: { in: [buyerEmail, adminEmail] } },
      select: { id: true },
    });
    const staleIds = stale.map((row) => row.id);
    if (staleIds.length > 0) {
      await prisma.accountRole.deleteMany({ where: { accountId: { in: staleIds } } });
      await prisma.session.deleteMany({ where: { accountId: { in: staleIds } } });
      await prisma.profile.deleteMany({ where: { accountId: { in: staleIds } } });
      await prisma.account.deleteMany({ where: { id: { in: staleIds } } });
    }
  });

  afterAll(async () => {
    await prisma.notificationOutbox.deleteMany({
      where: { recipientEmail: { in: [buyerEmail, adminEmail] } },
    });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('включение 2FA: setup → неверный код 401 → верный код даёт резервные коды', async () => {
    buyer = request.agent(server);
    const { userId } = await registerUser(buyer, buyerEmail);
    buyerId = userId;
    accountIds.push(userId);

    const before = await buyer.get('/api/auth/me').expect(200);
    expect(before.body.mfa).toMatchObject({
      enabled: false,
      required: false,
      recoveryCodesLeft: 0,
      requiredAt: null,
    });

    const setup = await buyer.post('/api/auth/2fa/setup').expect(200);
    const secret = setup.body.secret as string;
    buyerSecret = secret;
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(setup.body.otpauthUri).toContain(`secret=${secret}`);

    const wrong = await buyer.post('/api/auth/2fa/verify').send({ code: '000000' }).expect(401);
    expect(wrong.body.code).toBe('MFA_CODE_INVALID');

    const verified = await buyer
      .post('/api/auth/2fa/verify')
      .send({ code: currentCode(secret) })
      .expect(200);
    expect(verified.body.recoveryCodes).toHaveLength(10);
    buyerRecoveryCodes = verified.body.recoveryCodes as string[];

    const after = await buyer.get('/api/auth/me').expect(200);
    expect(after.body.mfa).toMatchObject({
      enabled: true,
      required: false,
      recoveryCodesLeft: 10,
    });

    const rows = await mfaRows(userId);
    expect(rows.codes).toHaveLength(10);
    expect(rows.codes.every((row) => row.usedAt === null && row.codeHash.length === 64)).toBe(true);
    expect(rows.events).toEqual(['MFA_FAILED', 'MFA_ENABLED']);
  });

  it('вход с 2FA: пароль даёт challenge без cookie, код обменивается на сессию', async () => {
    const agent = request.agent(server);

    const login = await agent
      .post('/api/auth/login')
      .send({ email: buyerEmail, password: TEST_PASSWORD })
      .expect(200);
    const challengeToken = login.body.challengeToken as string;
    expect(login.body).toEqual({ mfaRequired: true, challengeToken });
    expect(login.headers['set-cookie']).toBeUndefined();

    // Без второго фактора сессии нет: cookie не выдан, `/auth/me` — 401.
    await agent.get('/api/auth/me').expect(401);

    // Токен подтверждения нельзя подставить вместо access-cookie (проверка `purpose`).
    const forged = await request(server)
      .get('/api/auth/me')
      .set('Cookie', `access_token=${challengeToken}`)
      .expect(401);
    expect(forged.body.code).toBe('INVALID_TOKEN');

    const wrong = await agent
      .post('/api/auth/2fa/challenge')
      .send({ challengeToken, code: '000000' })
      .expect(401);
    expect(wrong.body.code).toBe('MFA_CODE_INVALID');

    const challenge = await agent
      .post('/api/auth/2fa/challenge')
      .send({ challengeToken, code: currentCode(buyerSecret) })
      .expect(200);
    enableCsrf(agent, challenge);
    expect(challenge.body.user).toMatchObject({ email: buyerEmail });

    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body).toMatchObject({ email: buyerEmail, status: 'ACTIVE' });
    expect(me.body.mfa).toMatchObject({ enabled: true, required: false, recoveryCodesLeft: 10 });
  });

  it('битый challenge-токен — 401 MFA_CHALLENGE_INVALID', async () => {
    const response = await request(server)
      .post('/api/auth/2fa/challenge')
      .send({ challengeToken: 'not-a-token', code: '123456' })
      .expect(401);
    expect(response.body.code).toBe('MFA_CHALLENGE_INVALID');
  });

  it('резервный код одноразовый: вход по нему списывает код', async () => {
    const recovery = buyerRecoveryCodes[0] ?? '';
    const agent = request.agent(server);

    const login = await agent
      .post('/api/auth/login')
      .send({ email: buyerEmail, password: TEST_PASSWORD })
      .expect(200);
    const challenge = await agent
      .post('/api/auth/2fa/challenge')
      .send({ challengeToken: login.body.challengeToken, code: recovery })
      .expect(200);
    enableCsrf(agent, challenge);
    expect(challenge.body.user).toMatchObject({ email: buyerEmail });

    // Второй вход тем же кодом: нужен новый challenge, а код уже использован.
    const next = await agent
      .post('/api/auth/login')
      .send({ email: buyerEmail, password: TEST_PASSWORD })
      .expect(200);
    const reused = await agent
      .post('/api/auth/2fa/challenge')
      .send({ challengeToken: next.body.challengeToken, code: recovery })
      .expect(401);
    expect(reused.body.code).toBe('MFA_CODE_INVALID');

    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body.mfa).toMatchObject({ enabled: true, recoveryCodesLeft: 9 });
  });

  it('отключение 2FA: неверный код — 401, верный — 204 и событие MFA_DISABLED', async () => {
    const wrong = await buyer.post('/api/auth/2fa/disable').send({ code: '000000' }).expect(401);
    expect(wrong.body.code).toBe('MFA_CODE_INVALID');

    await buyer.post('/api/auth/2fa/disable').send({ code: currentCode(buyerSecret) }).expect(204);

    const me = await buyer.get('/api/auth/me').expect(200);
    expect(me.body.mfa).toMatchObject({ enabled: false, recoveryCodesLeft: 0 });

    const rows = await mfaRows(buyerId);
    expect(rows.codes).toHaveLength(0);
    expect(rows.events).toContain('MFA_DISABLED');
  });

  it('staff без 2FA получает 403 MFA_REQUIRED на /api/admin/*, с 2FA проходит', async () => {
    const admin = request.agent(server);
    const { userId } = await registerUser(admin, adminEmail);
    accountIds.push(userId);
    // Роль выдаётся в обход `PUT /admin/staff`, как в e2e админки: cookie перевыпускать не нужно.
    await prisma.accountRole.create({ data: { accountId: userId, role: 'ADMIN' } });

    const me = await admin.get('/api/auth/me').expect(200);
    expect(me.body.roles).toContain('ADMIN');
    expect(me.body.mfa).toMatchObject({ enabled: false, required: true });

    const denied = await admin.get('/api/admin/staff').expect(403);
    expect(denied.body.code).toBe('MFA_REQUIRED');
    expect(denied.body.details).toMatchObject({ roles: ['ADMIN'] });

    const setup = await admin.post('/api/auth/2fa/setup').expect(200);
    const secret = setup.body.secret as string;
    await admin.post('/api/auth/2fa/verify').send({ code: currentCode(secret) }).expect(200);

    const allowed = await admin.get('/api/admin/staff').expect(200);
    expect(allowed.body).toContainEqual({ userId, email: adminEmail, roles: ['ADMIN'] });

    // Обязательную для роли 2FA снять нельзя.
    const forbidden = await admin
      .post('/api/auth/2fa/disable')
      .send({ code: currentCode(secret) })
      .expect(409);
    expect(forbidden.body.code).toBe('MFA_DISABLE_FORBIDDEN');
  });

  it('без входа маршруты 2FA отвечают 401', async () => {
    await request(server).post('/api/auth/2fa/setup').expect(401);
    await request(server).post('/api/auth/2fa/verify').send({ code: '123456' }).expect(401);
    await request(server).post('/api/auth/2fa/disable').send({ code: '123456' }).expect(401);
  });
});
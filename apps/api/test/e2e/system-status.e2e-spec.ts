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
const adminEmail = `e2e-system-admin${suffix}@example.com`;
const buyerEmail = `e2e-system-buyer${suffix}@example.com`;
const flagKey = 'web.home.promo';
const createdWindowIds: string[] = [];
const accountIds: string[] = [];

type Agent = ReturnType<typeof request.agent>;

interface SystemStatusBody {
  readonly flags: Record<string, boolean>;
  readonly banner: { readonly text: string; readonly level: string } | null;
  readonly maintenance: { readonly message: string; readonly endsAt: string } | null;
  readonly serverTime: string;
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let admin: Agent;
let buyer: Agent;
let guest: Agent;

/** Окно вокруг «сейчас»: включается сразу, удаляется в конце сценария. */
const windowAroundNow = () => ({
  startsAt: new Date(Date.now() - 60_000).toISOString(),
  endsAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  message: 'E2E: обновляем витрину',
});


describe('Этап 0.3 программы: статус сервиса, флаги, баннер, обслуживание', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    admin = request.agent(server);
    buyer = request.agent(server);
    guest = request.agent(server);
    const adminSession = await registerUser(admin, adminEmail);
    const buyerSession = await registerUser(buyer, buyerEmail);
    accountIds.push(adminSession.userId, buyerSession.userId);
    await prisma.accountRole.create({ data: { accountId: adminSession.userId, role: 'ADMIN' } });
  });

  afterAll(async () => {
    if (createdWindowIds.length > 0) {
      await prisma.maintenanceWindow.deleteMany({ where: { id: { in: createdWindowIds } } });
    }
    await prisma.systemBanner.deleteMany({ where: { id: 'default' } });
    await prisma.featureFlag.updateMany({ where: { key: flagKey }, data: { enabled: true } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('статус доступен гостю: флаги, время сервера, нет баннера и обслуживания', async () => {
    const response = await request(server).get('/api/system/status').expect(200);
    const body = response.body as SystemStatusBody;

    expect(typeof body.flags[flagKey]).toBe('boolean');
    expect(Number.isNaN(Date.parse(body.serverTime))).toBe(false);
    expect(body.banner).toBeNull();
    expect(body.maintenance).toBeNull();
  });

  it('флаги меняет только ADMIN, неизвестный ключ — 404, пустой патч — 422', async () => {
    await buyer.get('/api/admin/system/flags').expect(403);
    await guest.get('/api/admin/system/flags').expect(401);

    const list = await admin.get('/api/admin/system/flags').expect(200);
    const rows = list.body as { key: string; version: number }[];
    const before = rows.find((flag) => flag.key === flagKey);
    expect(before).toBeDefined();

    const patched = await admin
      .patch(`/api/admin/system/flags/${flagKey}`)
      .send({ enabled: false, comment: 'E2E: выключили блок' })
      .expect(200);
    expect(patched.body).toMatchObject({ key: flagKey, enabled: false });
    expect((patched.body as { version: number }).version).toBe((before?.version ?? 0) + 1);

    const status = await request(server).get('/api/system/status').expect(200);
    expect((status.body as SystemStatusBody).flags[flagKey]).toBe(false);

    await admin.patch('/api/admin/system/flags/unknown.flag').send({ enabled: true }).expect(404);
    await admin.patch(`/api/admin/system/flags/${flagKey}`).send({}).expect(422);
    await admin.patch(`/api/admin/system/flags/${flagKey}`).send({ enabled: true }).expect(200);
  });

  it('баннер появляется в статусе и снимается', async () => {
    await admin
      .put('/api/admin/system/banner')
      .send({
        text: 'E2E: ночные работы',
        level: 'warning',
        startsAt: new Date(Date.now() - 60_000).toISOString(),
        endsAt: new Date(Date.now() + 60 * 60_000).toISOString(),
      })
      .expect(200);

    const status = await request(server).get('/api/system/status').expect(200);
    expect((status.body as SystemStatusBody).banner).toMatchObject({
      text: 'E2E: ночные работы',
      level: 'warning',
    });

    await admin.delete('/api/admin/system/banner').expect(204);
    const cleared = await request(server).get('/api/system/status').expect(200);
    expect((cleared.body as SystemStatusBody).banner).toBeNull();
  });

  it('баннер с окончанием раньше начала отклоняется — 422', async () => {
    await admin
      .put('/api/admin/system/banner')
      .send({
        text: 'E2E: невозможный период',
        startsAt: new Date(Date.now() + 60_000).toISOString(),
        endsAt: new Date(Date.now() - 60_000).toISOString(),
      })
      .expect(422);
  });

  it('в обслуживании изменяющие запросы — 503, чтение и staff проходят', async () => {
    const created = await admin
      .post('/api/admin/system/maintenance')
      .send(windowAroundNow())
      .expect(201);
    const windowId = (created.body as { id?: string }).id ?? '';
    if (windowId) {
      createdWindowIds.push(windowId);
    }

    // Проверка обслуживания кэшируется на 5 секунд: ждём истечения кэша, иначе окно
    // не успеет подействовать на уже закэшированный ответ «не активен».
    await new Promise((resolve) => setTimeout(resolve, 5_100));

    // Авторизация приоритетнее обслуживания: гарды выполняются раньше интерсептора,
    // поэтому проверяем вошедшего покупателя, а не гостя.
    const blocked = await buyer.post('/api/cart/items').send({ variantId: 'x', qty: 1 });
    expect(blocked.status).toBe(503);
    expect((blocked.body as { code?: string }).code).toBe('MAINTENANCE_ACTIVE');
    expect((blocked.body as { details?: { endedAt?: string } }).details).toMatchObject({
      message: 'E2E: обновляем витрину',
    });

    await request(server).get('/api/products').expect(200);
    await request(server).get('/api/system/status').expect(200);
    await admin.patch(`/api/admin/system/flags/${flagKey}`).send({ enabled: true }).expect(200);

    const status = await request(server).get('/api/system/status').expect(200);
    expect((status.body as SystemStatusBody).maintenance).toMatchObject({
      message: 'E2E: обновляем витрину',
    });

    if (windowId) {
      await prisma.maintenanceWindow.deleteMany({ where: { id: windowId } });
      createdWindowIds.length = 0;
    }
    await new Promise((resolve) => setTimeout(resolve, 5_100));
    const statusAfter = await request(server).get('/api/system/status').expect(200);
    expect((statusAfter.body as SystemStatusBody).maintenance).toBeNull();
  }, 30_000);

  it('окно обслуживания в прошлом отклоняется — 422', async () => {
    await admin
      .post('/api/admin/system/maintenance')
      .send({
        startsAt: new Date(Date.now() - 3 * 60 * 60_000).toISOString(),
        endsAt: new Date(Date.now() - 2 * 60 * 60_000).toISOString(),
        message: 'E2E: прошедшее окно',
      })
      .expect(422);
  });
});

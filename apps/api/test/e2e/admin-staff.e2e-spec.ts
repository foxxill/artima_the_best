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
const adminEmail = `e2e-staff-admin${suffix}@example.com`;
const buyerEmail = `e2e-staff-buyer${suffix}@example.com`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let admin: Agent;
let buyer: Agent;
let adminId = '';
let buyerId = '';

const accountIds: string[] = [];

describe('Этап 2: роли команды', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    admin = request.agent(server);
    buyer = request.agent(server);
    adminId = (await registerUser(admin, adminEmail)).userId;
    buyerId = (await registerUser(buyer, buyerEmail)).userId;
    accountIds.push(adminId, buyerId);
  });

  afterAll(async () => {
    await prisma.roleChangeEvent.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('покупатель без staff-роли получает 403 ROLE_REQUIRED', async () => {
    const response = await buyer.get('/api/admin/staff').expect(403);
    expect(response.body.code).toBe('ROLE_REQUIRED');
  });

  it('админ из БД проходит RolesGuard по тому же cookie и выдаёт модератора', async () => {
    // Cookie админа выпущен при регистрации без ADMIN: роль читается из БД, перевыпуск не нужен.
    await prisma.accountRole.create({ data: { accountId: adminId, role: 'ADMIN' } });

    const list = await admin.get('/api/admin/staff').expect(200);
    expect(list.body).toEqual([{ userId: adminId, email: adminEmail, roles: ['ADMIN'] }]);

    const granted = await admin
      .put('/api/admin/staff')
      .send({ email: buyerEmail, roles: ['MODERATOR'] })
      .expect(200);
    expect(granted.body).toEqual({ userId: buyerId, email: buyerEmail, roles: ['MODERATOR'] });

    const updated = await admin.get('/api/admin/staff').expect(200);
    expect(updated.body).toEqual([
      { userId: adminId, email: adminEmail, roles: ['ADMIN'] },
      { userId: buyerId, email: buyerEmail, roles: ['MODERATOR'] },
    ]);
  });

  it('модератор не управляет командой, снятие роли действует сразу и не трогает BUYER', async () => {
    const moderatorDenied = await buyer.get('/api/admin/staff').expect(403);
    expect(moderatorDenied.body.code).toBe('ROLE_REQUIRED');

    await admin.put('/api/admin/staff').send({ email: buyerEmail, roles: [] }).expect(200);

    const revoked = await buyer.get('/api/admin/staff').expect(403);
    expect(revoked.body.code).toBe('ROLE_REQUIRED');

    const orders = await buyer.get('/api/orders').expect(200);
    expect(Array.isArray(orders.body)).toBe(true);

    const roles = await prisma.accountRole.findMany({ where: { accountId: buyerId } });
    expect(roles.map((row) => row.role)).toEqual(['BUYER']);

    const events = await prisma.roleChangeEvent.findMany({
      where: { accountId: buyerId },
      orderBy: { createdAt: 'asc' },
    });
    expect(events.map((event) => event.roles)).toEqual([['MODERATOR'], []]);
    expect(events.every((event) => event.actorUserId === adminId)).toBe(true);
  });

  it('админ не снимает ADMIN с себя, неизвестный email — 404, дубли ролей — 422', async () => {
    const own = await admin
      .put('/api/admin/staff')
      .send({ email: adminEmail, roles: ['MODERATOR'] })
      .expect(409);
    expect(own.body.code).toBe('CANNOT_REVOKE_OWN_ADMIN');

    const missing = await admin
      .put('/api/admin/staff')
      .send({ email: `e2e-staff-nobody${suffix}@example.com`, roles: ['MODERATOR'] })
      .expect(404);
    expect(missing.body.code).toBe('ACCOUNT_NOT_FOUND');

    const duplicate = await admin
      .put('/api/admin/staff')
      .send({ email: buyerEmail, roles: ['MODERATOR', 'MODERATOR'] })
      .expect(422);
    expect(duplicate.body.code).toBe('VALIDATION_ERROR');
  });
});

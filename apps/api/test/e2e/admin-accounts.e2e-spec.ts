import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { loginUser, registerUser, TEST_PASSWORD } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const prefix = `e2e-acc${suffix}`;
const adminEmail = `${prefix}-admin@example.com`;
const moderatorEmail = `${prefix}-moderator@example.com`;
const buyerEmail = `${prefix}-buyer@example.com`;
const sellerEmail = `${prefix}-seller@example.com`;
const deletedEmail = `${prefix}-deleted@example.com`;

type Agent = ReturnType<typeof request.agent>;

interface AccountItem {
  readonly id: string;
  readonly email: string;
  readonly status: string;
  readonly roles: readonly string[];
  readonly createdAt: string;
  readonly lastLoginAt: string | null;
}

interface AccountPage {
  readonly items: readonly AccountItem[];
  readonly nextCursor: string | null;
}

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let admin: Agent;
let moderator: Agent;
let buyer: Agent;
let adminId = '';
let moderatorId = '';
let buyerId = '';
let sellerId = '';
let deletedId = '';
const accountIds: string[] = [];

async function listAccounts(query: string): Promise<AccountPage> {
  const response = await admin.get(`/api/admin/accounts?${query}`).expect(200);
  return response.body as AccountPage;
}

describe('Этап 5 «Демо v2»: аккаунты в админке', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    admin = request.agent(server);
    moderator = request.agent(server);
    buyer = request.agent(server);
    const seller = request.agent(server);
    adminId = (await registerUser(admin, adminEmail)).userId;
    moderatorId = (await registerUser(moderator, moderatorEmail)).userId;
    buyerId = (await registerUser(buyer, buyerEmail)).userId;
    sellerId = (await registerUser(seller, sellerEmail)).userId;
    await prisma.accountRole.createMany({
      data: [
        { accountId: adminId, role: 'ADMIN' },
        { accountId: moderatorId, role: 'MODERATOR' },
        { accountId: sellerId, role: 'SELLER' },
      ],
    });

    const deleted = await prisma.account.create({
      data: {
        email: deletedEmail,
        status: 'DELETED',
        roles: { create: { role: 'BUYER' } },
      },
    });
    deletedId = deleted.id;
    accountIds.push(adminId, moderatorId, buyerId, sellerId, deletedId);

    await prisma.profile.update({
      where: { accountId: buyerId },
      data: { displayName: 'Анна Покупатель', phone: '+79990000000' },
    });
  });

  afterAll(async () => {
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.roleChangeEvent.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('доступ: гость 401, покупатель 403, модератор читает, но не меняет статус', async () => {
    await request(server).get('/api/admin/accounts').expect(401);
    const buyerDenied = await buyer.get('/api/admin/accounts').expect(403);
    expect(buyerDenied.body.code).toBe('ROLE_REQUIRED');

    const moderatorList = await moderator
      .get(`/api/admin/accounts?q=${encodeURIComponent(prefix)}`)
      .expect(200);
    expect((moderatorList.body as AccountPage).items).toHaveLength(5);

    const moderatorPatch = await moderator
      .patch(`/api/admin/accounts/${buyerId}/status`)
      .send({ status: 'BLOCKED' })
      .expect(403);
    expect(moderatorPatch.body.code).toBe('ROLE_REQUIRED');

    const adminList = await admin
      .get(`/api/admin/accounts?q=${encodeURIComponent(prefix)}`)
      .expect(200);
    expect((adminList.body as AccountPage).items).toHaveLength(5);
  });

  it('поиск по email регистронезависимый, фильтры по статусу и роли', async () => {
    const upper = await listAccounts(
      `q=${encodeURIComponent(prefix.toUpperCase())}&limit=50`,
    );
    expect(upper.items).toHaveLength(5);

    const active = await listAccounts(
      `q=${encodeURIComponent(prefix)}&status=ACTIVE&limit=50`,
    );
    expect(active.items.map((item) => item.email).sort()).toEqual(
      [adminEmail, buyerEmail, moderatorEmail, sellerEmail].sort(),
    );

    const blocked = await listAccounts(
      `q=${encodeURIComponent(prefix)}&status=BLOCKED&limit=50`,
    );
    expect(blocked.items).toEqual([]);

    const sellers = await listAccounts(
      `q=${encodeURIComponent(prefix)}&role=SELLER&limit=50`,
    );
    expect(sellers.items.map((item) => item.email)).toEqual([sellerEmail]);
    expect(sellers.items[0]?.roles).toContain('SELLER');

    const admins = await listAccounts(
      `q=${encodeURIComponent(prefix)}&role=ADMIN&limit=50`,
    );
    expect(admins.items.map((item) => item.email)).toEqual([adminEmail]);
  });

  it('валидация query: статус, лимит и курсор', async () => {
    const badStatus = await admin.get('/api/admin/accounts?status=FOO').expect(422);
    expect(badStatus.body.code).toBe('VALIDATION_ERROR');

    const badLimit = await admin.get('/api/admin/accounts?limit=51').expect(422);
    expect(badLimit.body.code).toBe('VALIDATION_ERROR');

    const badCursor = await admin.get('/api/admin/accounts?cursor=garbage').expect(422);
    expect(badCursor.body.code).toBe('INVALID_CURSOR');
  });

  it('keyset-пагинация: страницы не пересекаются, курсор ведёт до конца', async () => {
    const base = `q=${encodeURIComponent(prefix)}&limit=2`;
    const first = await listAccounts(base);
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();

    const second = await listAccounts(
      `${base}&cursor=${encodeURIComponent(first.nextCursor ?? '')}`,
    );
    expect(second.items).toHaveLength(2);
    expect(second.nextCursor).not.toBeNull();

    const third = await listAccounts(
      `${base}&cursor=${encodeURIComponent(second.nextCursor ?? '')}`,
    );
    expect(third.items).toHaveLength(1);
    expect(third.nextCursor).toBeNull();

    const ids = [...first.items, ...second.items, ...third.items].map((item) => item.id);
    expect(new Set(ids).size).toBe(5);
  });

  it('карточка: роли, профиль, даты; без профиля — profile: null; неизвестный — 404', async () => {
    const response = await admin.get(`/api/admin/accounts/${buyerId}`).expect(200);
    expect(response.body).toMatchObject({
      id: buyerId,
      email: buyerEmail,
      status: 'ACTIVE',
      roles: ['BUYER'],
      profile: { displayName: 'Анна Покупатель', phone: '+79990000000' },
    });
    expect(response.body.createdAt).toBeTruthy();
    expect(response.body.lastLoginAt).toBeTruthy();
    expect(response.body).not.toHaveProperty('passwordHash');

    const deleted = await admin.get(`/api/admin/accounts/${deletedId}`).expect(200);
    expect(deleted.body).toMatchObject({ id: deletedId, status: 'DELETED', profile: null });

    const missing = await admin
      .get('/api/admin/accounts/00000000-0000-7000-8000-000000000000')
      .expect(404);
    expect(missing.body.code).toBe('ACCOUNT_NOT_FOUND');
  });

  it('блокировка сразу отбивает запросы и вход; разблокировка возвращает доступ', async () => {
    const blocked = await admin
      .patch(`/api/admin/accounts/${buyerId}/status`)
      .send({ status: 'BLOCKED' })
      .expect(200);
    expect(blocked.body).toMatchObject({ id: buyerId, status: 'BLOCKED' });

    // Действующий access-cookie блокируется сразу: verifier читает статус из БД.
    const currentToken = await buyer.get('/api/auth/me').expect(403);
    expect(currentToken.body.code).toBe('ACCOUNT_BLOCKED');

    const login = await request(server)
      .post('/api/auth/login')
      .send({ email: buyerEmail, password: TEST_PASSWORD })
      .expect(403);
    expect(login.body.code).toBe('ACCOUNT_BLOCKED');

    const filtered = await listAccounts(
      `q=${encodeURIComponent(prefix)}&status=BLOCKED`,
    );
    expect(filtered.items.map((item) => item.email)).toEqual([buyerEmail]);

    const unblocked = await admin
      .patch(`/api/admin/accounts/${buyerId}/status`)
      .send({ status: 'ACTIVE' })
      .expect(200);
    expect(unblocked.body).toMatchObject({ id: buyerId, status: 'ACTIVE' });

    const fresh = request.agent(server);
    await loginUser(fresh, buyerEmail);
    await buyer.get('/api/auth/me').expect(200);
  });

  it('self-block запрещён, удалённый аккаунт не реактивируется, цель только ACTIVE|BLOCKED', async () => {
    const self = await admin
      .patch(`/api/admin/accounts/${adminId}/status`)
      .send({ status: 'BLOCKED' })
      .expect(409);
    expect(self.body.code).toBe('CANNOT_BLOCK_SELF');
    await admin.get('/api/admin/accounts').expect(200);

    const resurrect = await admin
      .patch(`/api/admin/accounts/${deletedId}/status`)
      .send({ status: 'ACTIVE' })
      .expect(409);
    expect(resurrect.body.code).toBe('ACCOUNT_DELETED');

    const invalid = await admin
      .patch(`/api/admin/accounts/${buyerId}/status`)
      .send({ status: 'DELETED' })
      .expect(422);
    expect(invalid.body.code).toBe('VALIDATION_ERROR');

    const missing = await admin
      .patch('/api/admin/accounts/00000000-0000-7000-8000-000000000000/status')
      .send({ status: 'BLOCKED' })
      .expect(404);
    expect(missing.body.code).toBe('ACCOUNT_NOT_FOUND');
  });
});
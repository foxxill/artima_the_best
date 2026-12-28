import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { approveShop, enableCsrf, registerUser, TEST_PASSWORD } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const ownerEmail = `e2e-team-owner${suffix}@example.com`;
const catalogEmail = `e2e-team-catalog${suffix}@example.com`;
const viewerEmail = `e2e-team-viewer${suffix}@example.com`;
const outsiderEmail = `e2e-team-outsider${suffix}@example.com`;

type Agent = ReturnType<typeof request.agent>;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
let owner: Agent;
let catalogMember: Agent;
let viewerMember: Agent;
let outsider: Agent;
let shopId = '';
let ownerId = '';
let catalogId = '';
let viewerId = '';
let outsiderId = '';
const accountIds: string[] = [];

/** Ссылка из письма-приглашения: воркер в тестах выключен, строка ждёт в outbox. */
async function invitationLink(email: string): Promise<string> {
  const rows = await prisma.notificationOutbox.findMany({
    where: { recipientEmail: email, templateCode: 'team.invitation' },
    orderBy: { createdAt: 'desc' },
  });
  const data = rows[0]?.data as { link?: string } | undefined;
  return data?.link ?? '';
}

function tokenFrom(link: string): string {
  return link.replace('/invite/', '');
}

describe('Этап 3.4: команда бренда и права', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;

    // Подчистка после прерванного прогона: бренды, приглашения и аккаунты теста.
    await prisma.shop.deleteMany({ where: { slug: { startsWith: 'e2e-team-' } } });
    const stale = await prisma.account.findMany({
      where: { email: { startsWith: 'e2e-team-' } },
      select: { id: true },
    });
    const staleIds = stale.map((row) => row.id);
    if (staleIds.length > 0) {
      await prisma.accountRole.deleteMany({ where: { accountId: { in: staleIds } } });
      await prisma.session.deleteMany({ where: { accountId: { in: staleIds } } });
      await prisma.profile.deleteMany({ where: { accountId: { in: staleIds } } });
      await prisma.account.deleteMany({ where: { id: { in: staleIds } } });
    }

    owner = request.agent(server);
    catalogMember = request.agent(server);
    viewerMember = request.agent(server);
    outsider = request.agent(server);

    ownerId = (await registerUser(owner, ownerEmail)).userId;
    catalogId = (await registerUser(catalogMember, catalogEmail)).userId;
    outsiderId = (await registerUser(outsider, outsiderEmail)).userId;
    accountIds.push(ownerId, catalogId, outsiderId);

    const shop = await owner
      .post('/api/shops')
      .send({ name: 'Мастерская Команды', slug: `e2e-team-shop${suffix}`, city: 'Тверь' })
      .expect(201);
    shopId = shop.body.shop.id;
    await approveShop(app, shopId);
  });

  afterAll(async () => {
    await prisma.notificationOutbox.deleteMany({
      where: { recipientEmail: { in: [ownerEmail, catalogEmail, viewerEmail, outsiderEmail] } },
    });
    await prisma.shop.deleteMany({ where: { id: shopId } });
    await prisma.accountRole.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('владелец видит свою роль и полную карту прав', async () => {
    const access = await owner.get('/api/studio/access').expect(200);

    expect(access.body).toMatchObject({
      shopId,
      role: 'SHOP_OWNER',
      roleLabel: 'Владелец',
    });
    expect(access.body.permissions).toMatchObject({
      BRAND_SPACE: 'FULL',
      CATALOG: 'FULL',
      ORDERS: 'FULL',
      TEAM: 'FULL',
      AGREEMENT: 'FULL',
      REQUISITES: 'FULL',
    });

    const team = await owner.get('/api/studio/team').expect(200);
    expect(team.body).toMatchObject({ shopId, myRole: 'SHOP_OWNER', limit: 2 });
    expect(team.body.members).toEqual([
      expect.objectContaining({ accountId: ownerId, email: ownerEmail, isOwner: true }),
    ]);
    expect(team.body.invitations).toEqual([]);
  });

  it('приглашение существующего аккаунта: письмо, карточка и принятие', async () => {
    const invited = await owner
      .post('/api/studio/team')
      .send({ email: catalogEmail, role: 'SHOP_CATALOG' })
      .expect(201);

    expect(invited.body.invitations).toHaveLength(1);
    expect(invited.body.invitations[0]).toMatchObject({
      email: catalogEmail,
      role: 'SHOP_CATALOG',
      roleLabel: 'Каталог',
      status: 'PENDING',
      expired: false,
    });

    const link = await invitationLink(catalogEmail);
    expect(link).toMatch(/^\/invite\/[A-Za-z0-9_-]+$/);
    const token = tokenFrom(link);

    const card = await request(server).get(`/api/auth/invitations/${token}`).expect(200);
    expect(card.body).toMatchObject({
      shopName: 'Мастерская Команды',
      email: catalogEmail,
      role: 'SHOP_CATALOG',
      accountExists: true,
    });

    const accepted = await catalogMember.post(`/api/auth/invitations/${token}/accept`).expect(200);
    expect(accepted.body).toMatchObject({ shopId, role: 'SHOP_CATALOG' });
    expect(accepted.body.user.roles).toContain('SELLER');

    const me = await catalogMember.get('/api/auth/me').expect(200);
    expect(me.body.roles).toEqual(expect.arrayContaining(['BUYER', 'SELLER']));

    const access = await catalogMember.get('/api/studio/access').expect(200);
    expect(access.body).toMatchObject({ role: 'SHOP_CATALOG', roleLabel: 'Каталог' });
    expect(access.body.permissions).toMatchObject({
      CATALOG: 'FULL',
      ORDERS: 'READ',
      TEAM: 'NONE',
      AGREEMENT: 'NONE',
    });

    const repeated = await catalogMember.post(`/api/auth/invitations/${token}/accept`).expect(409);
    expect(repeated.body.code).toBe('INVITATION_ALREADY_USED');
  });

  it('матрица прав работает на API: каталог видит товары и заказы, но не меняет заказы', async () => {
    await catalogMember.get('/api/seller/products').expect(200);
    await catalogMember.get('/api/seller/orders').expect(200);

    // Brand Space роли «Каталог» недоступен целиком — даже на чтение.
    const onboarding = await catalogMember.get('/api/studio/onboarding').expect(403);
    expect(onboarding.body.details).toMatchObject({ action: 'BRAND_SPACE', role: 'SHOP_CATALOG' });

    const ship = await catalogMember.post('/api/seller/orders/any-id/ship').send({}).expect(403);
    expect(ship.body.code).toBe('ROLE_REQUIRED');
    expect(ship.body.details).toMatchObject({ action: 'ORDERS', role: 'SHOP_CATALOG' });

    const team = await catalogMember.get('/api/studio/team').expect(403);
    expect(team.body.details).toMatchObject({ action: 'TEAM' });

    const goLive = await catalogMember.post('/api/studio/go-live').expect(403);
    expect(goLive.body.details).toMatchObject({ action: 'AGREEMENT' });

    const brandSpace = await catalogMember
      .patch('/api/shops/me')
      .send({ city: 'Тверь' })
      .expect(403);
    expect(brandSpace.body.details).toMatchObject({ action: 'BRAND_SPACE' });
  });


  it('повторное приглашение обновляет срок, отказ закрывает ссылку', async () => {
    const first = await owner
      .post('/api/studio/team')
      .send({ email: viewerEmail, role: 'SHOP_VIEWER' })
      .expect(201);
    const firstInvitation = first.body.invitations.find(
      (item: { email: string }) => item.email === viewerEmail,
    );
    expect(firstInvitation).toBeDefined();

    const second = await owner
      .post('/api/studio/team')
      .send({ email: viewerEmail, role: 'SHOP_VIEWER' })
      .expect(201);
    const secondInvitation = second.body.invitations.find(
      (item: { email: string }) => item.email === viewerEmail,
    );
    expect(secondInvitation.id).toBe(firstInvitation.id);
    expect(new Date(secondInvitation.expiresAt).getTime()).toBeGreaterThanOrEqual(
      new Date(firstInvitation.expiresAt).getTime(),
    );
    expect(
      second.body.invitations.filter((item: { email: string }) => item.email === viewerEmail),
    ).toHaveLength(1);

    const token = tokenFrom(await invitationLink(viewerEmail));
    await request(server).post(`/api/auth/invitations/${token}/decline`).expect(204);

    const card = await request(server).get(`/api/auth/invitations/${token}`).expect(409);
    expect(card.body.code).toBe('INVITATION_ALREADY_USED');
  });

  it('просроченное приглашение — 410 INVITATION_EXPIRED', async () => {
    const invited = await owner
      .post('/api/studio/team')
      .send({ email: viewerEmail, role: 'SHOP_VIEWER' })
      .expect(201);
    const invitation = invited.body.invitations.find(
      (item: { email: string; status: string }) =>
        item.email === viewerEmail && item.status === 'PENDING',
    );
    expect(invitation).toBeDefined();

    const token = tokenFrom(await invitationLink(viewerEmail));
    // CHECK `expiresAt > createdAt`: сдвигаем обе даты в прошлое.
    await prisma.shopInvitation.update({
      where: { id: invitation.id },
      data: {
        createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const card = await request(server).get(`/api/auth/invitations/${token}`).expect(410);
    expect(card.body.code).toBe('INVITATION_EXPIRED');

    const accept = await viewerMember
      .post(`/api/auth/invitations/${token}/accept`)
      .send({ password: TEST_PASSWORD })
      .expect(410);
    expect(accept.body.code).toBe('INVITATION_EXPIRED');

    // Возвращаем срок: приглашение снова ожидает решения.
    await prisma.shopInvitation.update({
      where: { id: invitation.id },
      data: { expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
    });
  });

  it('регистрация по приглашению: новый аккаунт получает SELLER и роль наблюдателя', async () => {
    const token = tokenFrom(await invitationLink(viewerEmail));

    const withoutPassword = await viewerMember
      .post(`/api/auth/invitations/${token}/accept`)
      .send({})
      .expect(422);
    expect(withoutPassword.body.code).toBe('VALIDATION_ERROR');

    const response = await viewerMember
      .post(`/api/auth/invitations/${token}/accept`)
      .send({ password: TEST_PASSWORD })
      .expect(200);
    enableCsrf(viewerMember, response);

    expect(response.body).toMatchObject({ shopId, role: 'SHOP_VIEWER' });
    expect(response.body.user.email).toBe(viewerEmail);
    expect(response.body.user.roles).toEqual(expect.arrayContaining(['BUYER', 'SELLER']));
    viewerId = response.body.user.userId as string;
    accountIds.push(viewerId);

    const access = await viewerMember.get('/api/studio/access').expect(200);
    expect(access.body).toMatchObject({ role: 'SHOP_VIEWER', roleLabel: 'Наблюдатель' });
    expect(access.body.permissions).toMatchObject({
      CATALOG: 'READ',
      ORDERS: 'READ',
      TEAM: 'NONE',
      PAYOUTS: 'NONE',
    });

    await viewerMember.get('/api/seller/products').expect(200);
    // Наблюдатель читает Brand Space, но не меняет его.
    await viewerMember.get('/api/studio/onboarding').expect(200);
    const create = await viewerMember.post('/api/seller/products').send({}).expect(403);
    expect(create.body.details).toMatchObject({ action: 'CATALOG', role: 'SHOP_VIEWER' });

    const team = await viewerMember.get('/api/studio/team').expect(403);
    expect(team.body.code).toBe('ROLE_REQUIRED');
  });


  it('лимит P0: третий участник — 409 TEAM_LIMIT_REACHED', async () => {
    const blocked = await owner
      .post('/api/studio/team')
      .send({ email: `e2e-team-extra${suffix}@example.com`, role: 'SHOP_VIEWER' })
      .expect(409);
    expect(blocked.body.code).toBe('TEAM_LIMIT_REACHED');
    expect(blocked.body.details).toMatchObject({ limit: 2, members: 2, pendingInvitations: 0 });
  });

  it('владельца нельзя удалить или понизить, участника — можно', async () => {
    const removeOwner = await owner.delete(`/api/studio/team/${ownerId}`).expect(409);
    expect(removeOwner.body.code).toBe('CANNOT_REMOVE_OWNER');

    const demoteOwner = await owner
      .patch(`/api/studio/team/${ownerId}`)
      .send({ role: 'SHOP_VIEWER' })
      .expect(409);
    expect(demoteOwner.body.code).toBe('CANNOT_REMOVE_OWNER');

    const changed = await owner
      .patch(`/api/studio/team/${catalogId}`)
      .send({ role: 'SHOP_ORDERS' })
      .expect(200);
    expect(
      changed.body.members.find((member: { accountId: string }) => member.accountId === catalogId),
    ).toMatchObject({ role: 'SHOP_ORDERS', roleLabel: 'Заказы' });

    // Новая роль действует сразу: каталог больше не меняет товары, но читает их.
    const create = await catalogMember.post('/api/seller/products').send({}).expect(403);
    expect(create.body.details).toMatchObject({ action: 'CATALOG', role: 'SHOP_ORDERS' });
    await catalogMember.get('/api/seller/products').expect(200);
  });

  it('удалённый участник теряет доступ к бренду', async () => {
    const removed = await owner.delete(`/api/studio/team/${catalogId}`).expect(200);
    expect(
      removed.body.members.some((member: { accountId: string }) => member.accountId === catalogId),
    ).toBe(false);

    const access = await catalogMember.get('/api/studio/access').expect(404);
    expect(access.body.code).toBe('SHOP_NOT_FOUND');
    const products = await catalogMember.get('/api/seller/products').expect(404);
    expect(products.body.code).toBe('SHOP_NOT_FOUND');
  });

  it('роль SELLER без бренда не открывает кабинет', async () => {
    await prisma.accountRole.create({ data: { accountId: outsiderId, role: 'SELLER' } });

    const access = await outsider.get('/api/studio/access').expect(404);
    expect(access.body.code).toBe('SHOP_NOT_FOUND');

    const team = await outsider.get('/api/studio/team').expect(404);
    expect(team.body.code).toBe('SHOP_NOT_FOUND');
  });

  it('приглашение на чужой email не принимается, неизвестный токен — 404', async () => {
    // Освобождаем место: удаляем наблюдателя, затем приглашаем его же email.
    await owner.delete(`/api/studio/team/${viewerId}`).expect(200);
    const invited = await owner
      .post('/api/studio/team')
      .send({ email: viewerEmail, role: 'SHOP_VIEWER' })
      .expect(201);
    expect(
      invited.body.invitations.some((item: { status: string }) => item.status === 'PENDING'),
    ).toBe(true);

    const token = tokenFrom(await invitationLink(viewerEmail));
    const mismatch = await outsider.post(`/api/auth/invitations/${token}/accept`).expect(403);
    expect(mismatch.body.code).toBe('INVITATION_EMAIL_MISMATCH');

    const unknown = await request(server).get('/api/auth/invitations/unknown-token').expect(404);
    expect(unknown.body.code).toBe('INVITATION_INVALID');
  });
});


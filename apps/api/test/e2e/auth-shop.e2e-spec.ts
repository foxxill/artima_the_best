import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import {
  approveShop,
  enableCsrf,
  loginUser,
  registerUser,
  TEST_PASSWORD,
} from '../support/auth.js';

const runId = Date.now().toString(36);
const email = `e2e-buyer-${runId}@example.com`;
const localPart = `e2e-buyer-${runId}`;
const slug = `e2e-shop-${runId}`;
const secondEmail = `e2e-second-${runId}@example.com`;
const thirdEmail = `e2e-third-${runId}@example.com`;

let app: INestApplication;
let prisma: PrismaService;
let agent: ReturnType<typeof request.agent>;
let accountId = '';
let secondAccountId = '';
let thirdAccountId = '';
let shopId = '';

function setCookieOf(response: request.Response): string {
  return (response.headers['set-cookie'] as unknown as string[] | undefined)?.[0] ?? '';
}

/** Сценарий этапа 1 целиком на настоящей БД: cookie, профиль, мастерская, витрина. */
describe('Этап 1: вход-заглушка, профиль, мастерская', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    agent = request.agent(app.getHttpServer());
  });

  afterAll(async () => {
    for (const id of [accountId, secondAccountId, thirdAccountId].filter(
      (value) => value.length > 0,
    )) {
      await prisma.shop.deleteMany({ where: { ownerUserId: id } });
      await prisma.profile.deleteMany({ where: { accountId: id } });
      await prisma.account.deleteMany({ where: { id } });
    }
    await app?.close();
  });

  it('регистрация по email ставит httpOnly cookie и возвращает профиль', async () => {
    const response = await agent
      .post('/api/auth/register')
      .send({ email: `  ${email.toUpperCase()} `, password: TEST_PASSWORD })
      .expect(201);

    accountId = response.body.user.userId;
    // Агент зарегистрирован вручную (не через хелпер) — CSRF-токен запоминаем сами.
    enableCsrf(agent, response);
    expect(response.body.user.email).toBe(email);
    expect(response.body.user.roles).toEqual(['BUYER']);
    expect(response.body.profile.displayName).toBe(localPart);
    expect(response.body.profile.accountId).toBe(accountId);

    const cookie = setCookieOf(response);
    expect(cookie).toContain('access_token=');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
  });

  it('повторная регистрация — 409, а вход возвращает тот же аккаунт', async () => {
    await agent
      .post('/api/auth/register')
      .send({ email, password: TEST_PASSWORD })
      .expect(409);

    const session = await loginUser(agent, email);
    expect(session.userId).toBe(accountId);
  });

  it('GET /api/auth/me отдаёт аккаунт с ролями', async () => {
    const response = await agent.get('/api/auth/me').expect(200);

    expect(response.body).toMatchObject({
      userId: accountId,
      email,
      roles: ['BUYER'],
      status: 'ACTIVE',
    });
    expect(typeof response.headers['x-request-id']).toBe('string');
  });

  it('без cookie — 401 в едином формате ошибки', async () => {
    const response = await request(app.getHttpServer()).get('/api/auth/me').expect(401);

    expect(response.body.code).toBe('UNAUTHORIZED');
    expect(typeof response.body.requestId).toBe('string');
  });

  it('email без домена верхнего уровня — 422, а не падение БД', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'anna@localhost', password: TEST_PASSWORD })
      .expect(422);

    expect(response.body.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(response.body.details.issues)).toBe(true);
  });

  it('короткий пароль — 422', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: `short-${runId}@example.com`, password: '123' })
      .expect(422);

    expect(response.body.code).toBe('VALIDATION_ERROR');
  });

  it('неверный пароль — 401 INVALID_CREDENTIALS', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: 'wrong-password-123' })
      .expect(401);

    expect(response.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('профиль редактируется через PATCH /api/profile', async () => {
    const response = await agent
      .patch('/api/profile')
      .send({ displayName: '  Анна  ', phone: '+7 (999) 123-45-67' })
      .expect(200);

    expect(response.body.displayName).toBe('Анна');
    expect(response.body.phone).toBe('+7 (999) 123-45-67');
  });

  it('до создания мастерской /api/shops/me — 404 SHOP_NOT_FOUND', async () => {
    const response = await agent.get('/api/shops/me').expect(404);

    expect(response.body.code).toBe('SHOP_NOT_FOUND');
  });

  it('создание мастерской выдаёт SELLER и перевыпускает cookie', async () => {
    const response = await agent
      .post('/api/shops')
      .send({ name: 'Мастерская Анны', slug: slug.toUpperCase(), shippingPriceMinor: 50000 })
      .expect(201);

    shopId = response.body.shop.id;
    expect(response.body.shop).toMatchObject({
      ownerUserId: accountId,
      slug,
      shippingPriceMinor: 50000,
      pickupAvailable: true,
      status: 'DRAFT',
      returnPolicy: null,
    });
    expect(response.body.user.roles).toEqual(['BUYER', 'SELLER']);
    expect(setCookieOf(response)).toContain('access_token=');

    // Cookie с новой ролью уже в агенте: следующий запрос проходит RolesGuard.
    await agent.get('/api/shops/me').expect(200);
  });

  it('витрина по slug доступна без входа', async () => {
    // До одобрения бренд не виден на витрине: `DRAFT` даёт 404, как несуществующий.
    await request(app.getHttpServer()).get(`/api/shops/${slug}`).expect(404);
    await approveShop(app, shopId);

    const response = await request(app.getHttpServer()).get(`/api/shops/${slug}`).expect(200);

    expect(response.body).toMatchObject({ slug, name: 'Мастерская Анны' });
  });

  it('повторное создание мастерской — 409 SHOP_ALREADY_EXISTS', async () => {
    const response = await agent
      .post('/api/shops')
      .send({ name: 'Ещё одна', slug: `${slug}-two` })
      .expect(409);

    expect(response.body.code).toBe('SHOP_ALREADY_EXISTS');
  });

  it('чужой занятый slug — 409 SLUG_TAKEN', async () => {
    const second = request.agent(app.getHttpServer());
    const session = await registerUser(second, secondEmail);
    secondAccountId = session.userId;

    const response = await second
      .post('/api/shops')
      .send({ name: 'Другая мастерская', slug })
      .expect(409);

    expect(response.body.code).toBe('SLUG_TAKEN');
  });

  it('бренд без slug получает адрес из названия', async () => {
    const third = request.agent(app.getHttpServer());
    const session = await registerUser(third, thirdEmail);
    thirdAccountId = session.userId;

    const response = await third
      .post('/api/shops')
      .send({ name: `Керамика ${runId}` })
      .expect(201);

    expect(response.body.shop.slug).toBe(`keramika-${runId}`);
  });

  it('PATCH /api/shops/me меняет тариф доставки', async () => {
    const response = await agent
      .patch('/api/shops/me')
      .send({ shippingPriceMinor: 30000, pickupAvailable: false })
      .expect(200);

    expect(response.body).toMatchObject({ shippingPriceMinor: 30000, pickupAvailable: false });
  });

  it('несуществующая мастерская — 404', async () => {
    const response = await request(app.getHttpServer())
      .get(`/api/shops/no-such-shop-${runId}`)
      .expect(404);

    expect(response.body.code).toBe('SHOP_NOT_FOUND');
  });

  it('logout очищает cookie', async () => {
    const response = await agent.post('/api/auth/logout').expect(204);

    expect(setCookieOf(response)).toContain('access_token=;');
  });
});

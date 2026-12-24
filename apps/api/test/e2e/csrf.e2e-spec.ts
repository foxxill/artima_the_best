import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import {
  CSRF_TOKEN_COOKIE,
  CSRF_TOKEN_HEADER,
} from '../../src/shared/kernel/web/auth/auth.constants.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { TEST_PASSWORD } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const email = `e2e-csrf${suffix}@example.com`;
const UNAVAILABLE_VARIANT = '0199a0b1-c2d3-7456-8899-aabbccddeeff';

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
const accountIds: string[] = [];
let cookieHeader = '';
let csrfToken = '';

function rawCookies(response: request.Response): string[] {
  const raw = response.headers['set-cookie'] as unknown;
  return Array.isArray(raw) ? (raw as string[]) : raw ? [String(raw)] : [];
}

function cookiesOf(response: request.Response): Record<string, string> {
  const result: Record<string, string> = {};
  for (const cookie of rawCookies(response)) {
    const pair = cookie.split(';')[0] ?? '';
    const index = pair.indexOf('=');
    result[pair.slice(0, index)] = decodeURIComponent(pair.slice(index + 1));
  }
  return result;
}

describe('CSRF: double-submit cookie + x-csrf-token', () => {
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('гостю на GET выдаётся csrf-cookie, читаемая из JS', async () => {
    const response = await request(server).get('/api/categories').expect(200);
    const cookie = rawCookies(response).find((item) =>
      item.startsWith(`${CSRF_TOKEN_COOKIE}=`),
    );

    expect(cookie).toBeTruthy();
    expect(cookie).not.toContain('HttpOnly');
    expect(cookie).toContain('Path=/');
  });

  it('регистрация гостя проходит без CSRF-заголовка и выдаёт токен', async () => {
    const response = await request(server)
      .post('/api/auth/register')
      .send({ email, password: TEST_PASSWORD })
      .expect(201);
    accountIds.push(response.body.user.userId as string);

    const cookies = cookiesOf(response);
    csrfToken = cookies[CSRF_TOKEN_COOKIE] ?? '';
    expect(csrfToken.length).toBeGreaterThan(20);
    cookieHeader = Object.entries(cookies)
      .map(([name, value]) => `${name}=${value}`)
      .join('; ');
  });

  it('изменяющий запрос без заголовка — 403 CSRF_TOKEN_INVALID', async () => {
    const response = await request(server)
      .post('/api/cart/items')
      .set('Cookie', cookieHeader)
      .send({ variantId: UNAVAILABLE_VARIANT, qty: 1 })
      .expect(403);

    expect(response.body.code).toBe('CSRF_TOKEN_INVALID');
  });

  it('чужой CSRF-токен в заголовке — 403', async () => {
    const response = await request(server)
      .post('/api/cart/items')
      .set('Cookie', cookieHeader)
      .set(CSRF_TOKEN_HEADER, 'f'.repeat(43))
      .send({ variantId: UNAVAILABLE_VARIANT, qty: 1 })
      .expect(403);

    expect(response.body.code).toBe('CSRF_TOKEN_INVALID');
  });

  it('с верным токеном запрос проходит CSRF и доходит до use-case', async () => {
    const response = await request(server)
      .post('/api/cart/items')
      .set('Cookie', cookieHeader)
      .set(CSRF_TOKEN_HEADER, csrfToken)
      .send({ variantId: UNAVAILABLE_VARIANT, qty: 1 })
      .expect(404);

    expect(response.body.code).toBe('VARIANT_NOT_FOUND');
  });

  it('гость без cookie входа получает 401, а не CSRF-ошибку', async () => {
    const response = await request(server)
      .post('/api/cart/items')
      .send({ variantId: UNAVAILABLE_VARIANT, qty: 1 })
      .expect(401);

    expect(response.body.code).toBe('UNAUTHORIZED');
  });
});


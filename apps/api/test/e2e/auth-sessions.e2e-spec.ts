import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { CSRF_TOKEN_HEADER } from '../../src/shared/kernel/web/auth/auth.constants.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { TEST_PASSWORD } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const email = `e2e-session${suffix}@example.com`;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
const accountIds: string[] = [];

const ENV_KEYS = ['JWT_ACCESS_TTL', 'JWT_REFRESH_TTL', 'RATE_LIMIT_LOGIN_PER_MINUTE'] as const;

function captureEnv(): Record<string, string | undefined> {
  return Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
}

function restoreEnv(previous: Record<string, string | undefined>): void {
  for (const key of ENV_KEYS) {
    const value = previous[key];
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

/** Значения cookie из ответа: `{ access_token: '…', csrf_token: '…' }`. */
function cookiesOf(response: request.Response): Record<string, string> {
  const result: Record<string, string> = {};
  for (const cookie of rawCookies(response)) {
    const pair = cookie.split(';')[0] ?? '';
    const index = pair.indexOf('=');
    result[pair.slice(0, index)] = decodeURIComponent(pair.slice(index + 1));
  }
  return result;
}

function rawCookies(response: request.Response): string[] {
  const raw = response.headers['set-cookie'] as unknown;
  return Array.isArray(raw) ? (raw as string[]) : raw ? [String(raw)] : [];
}

function rawCookie(response: request.Response, name: string): string {
  return rawCookies(response).find((cookie) => cookie.startsWith(`${name}=`)) ?? '';
}

/** Запросы от имени браузера: cookie сессии + CSRF-заголовок как их шлёт SPA. */
function asBrowser(cookies: Record<string, string>) {
  const cookieHeader = Object.entries(cookies)
    .filter(([, value]) => value.length > 0)
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
  const csrf = cookies.csrf_token ?? '';
  return {
    get: (path: string) => request(server).get(path).set('Cookie', cookieHeader),
    post: (path: string) =>
      request(server)
        .post(path)
        .set('Cookie', cookieHeader)
        .set(CSRF_TOKEN_HEADER, csrf),
  };
}

async function register(): Promise<request.Response> {
  return request(server).post('/api/auth/register').send({ email, password: TEST_PASSWORD });
}

async function login(): Promise<request.Response> {
  return request(server).post('/api/auth/login').send({ email, password: TEST_PASSWORD });
}

describe('Сессии: refresh, ротация и отзыв', () => {
  const previousEnv = captureEnv();

  beforeAll(async () => {
    process.env.JWT_ACCESS_TTL = '15m';
    process.env.JWT_REFRESH_TTL = '30d';

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app, loadConfig());
    await app.init();

    prisma = app.get(PrismaService);
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    restoreEnv(previousEnv);
    await prisma.session.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.profile.deleteMany({ where: { accountId: { in: accountIds } } });
    await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
    await app?.close();
  });

  it('регистрация ставит три cookie: access, refresh и csrf', async () => {
    const response = await register();
    expect(response.status).toBe(201);
    accountIds.push(response.body.user.userId as string);

    const access = rawCookie(response, 'access_token');
    expect(access).toContain('HttpOnly');
    expect(access).toContain('SameSite=Lax');
    expect(access).toContain('Max-Age=900');

    const refresh = rawCookie(response, 'refresh_token');
    expect(refresh).toContain('HttpOnly');
    expect(refresh).toContain('Path=/api/auth');
    expect(refresh).toContain('Max-Age=2592000');

    const csrf = rawCookie(response, 'csrf_token');
    expect(csrf).not.toContain('HttpOnly');
    expect(csrf).toContain('Path=/');
  });

  it('refresh ротирует токены, а повтор старого токена гасит всё семейство', async () => {
    const cookies = cookiesOf(await login());

    const refreshed = await asBrowser(cookies).post('/api/auth/refresh').expect(200);
    expect(refreshed.body.user.email).toBe(email);
    const next = cookiesOf(refreshed);
    expect(next.access_token).toBeTruthy();
    expect(next.refresh_token).not.toBe(cookies.refresh_token);
    expect(next.csrf_token).not.toBe(cookies.csrf_token);

    // Новый access работает.
    await asBrowser(next).get('/api/auth/me').expect(200);

    // Старый refresh всплыл повторно — 401 и отзыв всего семейства.
    const reuse = await asBrowser(cookies).post('/api/auth/refresh').expect(401);
    expect(reuse.body.code).toBe('INVALID_TOKEN');

    const afterReuse = await asBrowser(next).post('/api/auth/refresh').expect(401);
    expect(afterReuse.body.code).toBe('INVALID_TOKEN');
  });

  it('logout отзывает сессию: refresh после выхода — 401', async () => {
    const cookies = cookiesOf(await login());
    await asBrowser(cookies).post('/api/auth/logout').expect(204);

    const refresh = await asBrowser(cookies).post('/api/auth/refresh').expect(401);
    expect(refresh.body.code).toBe('INVALID_TOKEN');
  });

  it('без refresh-cookie — 401 INVALID_TOKEN и очистка cookie', async () => {
    const response = await asBrowser({ access_token: 'x', csrf_token: 'y' })
      .post('/api/auth/refresh')
      .expect(401);
    expect(response.body.code).toBe('INVALID_TOKEN');
    expect(rawCookie(response, 'access_token')).toContain('access_token=;');
  });

  it('в БД лежит только sha256-хеш refresh-токена', async () => {
    const cookies = cookiesOf(await login());
    const stored = await prisma.session.findMany({
      where: { accountId: { in: accountIds } },
      select: { refreshTokenHash: true },
    });
    expect(stored.length).toBeGreaterThan(0);
    for (const row of stored) {
      expect(row.refreshTokenHash).not.toBe(cookies.refresh_token);
      expect(row.refreshTokenHash).toMatch(/^[0-9a-f]{64}$/);
    }
  });
});

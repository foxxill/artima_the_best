import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import { loadConfig } from '../../src/shared/kernel/config/index.js';
import { setupApp } from '../../src/shared/kernel/web/setup-app.js';
import { TEST_PASSWORD } from '../support/auth.js';

const runId = Date.now().toString(36);
const suffix = `-${runId}`;
const loginEmail = `e2e-limit-a${suffix}@example.com`;
const extraEmail = `e2e-limit-b${suffix}@example.com`;

const LOGIN_LIMIT = 3;
const REGISTER_LIMIT = 2;
const GLOBAL_LIMIT = 5;

let app: INestApplication;
let prisma: PrismaService;
let server: Server;
const accountIds: string[] = [];

const ENV_KEYS = [
  'RATE_LIMIT_ENABLED',
  'RATE_LIMIT_LOGIN_PER_MINUTE',
  'RATE_LIMIT_REGISTER_PER_HOUR',
  'RATE_LIMIT_GLOBAL_PER_MINUTE',
] as const;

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

function register(email: string) {
  return request(server).post('/api/auth/register').send({ email, password: TEST_PASSWORD });
}

function login(email: string, password: string) {
  return request(server).post('/api/auth/login').send({ email, password });
}

describe('Rate limit: login, register и общий лимит на IP', () => {
  const previousEnv = captureEnv();

  beforeAll(async () => {
    process.env.RATE_LIMIT_ENABLED = 'true';
    process.env.RATE_LIMIT_LOGIN_PER_MINUTE = String(LOGIN_LIMIT);
    process.env.RATE_LIMIT_REGISTER_PER_HOUR = String(REGISTER_LIMIT);
    process.env.RATE_LIMIT_GLOBAL_PER_MINUTE = String(GLOBAL_LIMIT);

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

  it('регистрация упирается в лимит: лишняя попытка — 429 с Retry-After', async () => {
    const first = await register(loginEmail).expect(201);
    accountIds.push(first.body.user.userId as string);
    const second = await register(extraEmail).expect(201);
    accountIds.push(second.body.user.userId as string);

    const blocked = await register(`e2e-limit-c${suffix}@example.com`).expect(429);
    expect(blocked.body.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('неудачные попытки входа упираются в лимит по ip+email', async () => {
    for (let attempt = 0; attempt < LOGIN_LIMIT; attempt += 1) {
      await login(loginEmail, 'wrong-password-123').expect(401);
    }

    const blocked = await login(loginEmail, TEST_PASSWORD).expect(429);
    expect(blocked.body.code).toBe('RATE_LIMITED');
    expect(Number(blocked.body.details.retryAfterSeconds)).toBeGreaterThan(0);

    // Другой email — своё ведро, лимит не мешает.
    await login(extraEmail, TEST_PASSWORD).expect(200);
  });

  it('общий лимит на IP ограничивает частые запросы', async () => {
    for (let index = 0; index < GLOBAL_LIMIT; index += 1) {
      await request(server).get('/api/categories').expect(200);
    }

    const blocked = await request(server).get('/api/categories').expect(429);
    expect(blocked.body.code).toBe('RATE_LIMITED');
  });
});

import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/shared/database/prisma.service.js';
import {
  CSRF_TOKEN_COOKIE,
  CSRF_TOKEN_HEADER,
} from '../../src/shared/kernel/web/auth/auth.constants.js';

/** Один пароль на все e2e-аккаунты: тесты проверяют поток, а не политику паролей. */
export const TEST_PASSWORD = 'test-password-123';

type Agent = ReturnType<typeof request.agent>;

export interface TestSession {
  readonly userId: string;
}

const CSRF_PATCHED = Symbol('art-shop-csrf-patched');

interface CsrfAgent extends Agent {
  csrfToken?: string;
  [CSRF_PATCHED]?: boolean;
}

/**
 * Double-submit CSRF: агенту с cookie входа нужен заголовок `x-csrf-token`.
 * После login/register хелпер запоминает токен и подставляет его во все изменяющие
 * запросы агента — тесты продолжают писаться как раньше. Спекам, которые сами
 * вызывают `/api/auth/*`, достаточно вызвать `enableCsrf(agent, response)`.
 */
export function enableCsrf(agent: Agent, response: request.Response): void {
  const token = csrfFromResponse(response);
  if (!token) {
    return;
  }

  const target = agent as CsrfAgent;
  target.csrfToken = token;
  if (target[CSRF_PATCHED]) {
    return;
  }
  target[CSRF_PATCHED] = true;

  for (const method of ['post', 'put', 'patch', 'delete'] as const) {
    const original = agent[method].bind(agent) as (...args: unknown[]) => request.Test;
    (agent as unknown as Record<string, unknown>)[method] = (...args: unknown[]) => {
      const test = original(...args);
      const current = (agent as CsrfAgent).csrfToken;
      return current ? test.set(CSRF_TOKEN_HEADER, current) : test;
    };
  }
}

function csrfFromResponse(response: request.Response): string | null {
  const raw = response.headers['set-cookie'] as unknown;
  const cookies = Array.isArray(raw) ? (raw as string[]) : raw ? [String(raw)] : [];
  for (const cookie of cookies) {
    if (cookie.startsWith(`${CSRF_TOKEN_COOKIE}=`)) {
      return decodeURIComponent(cookie.slice(CSRF_TOKEN_COOKIE.length + 1).split(';')[0] ?? '');
    }
  }
  return null;
}

/** Регистрирует покупателя и оставляет access-cookie в агенте. */
export async function registerUser(agent: Agent, email: string): Promise<TestSession> {
  const response = await agent
    .post('/api/auth/register')
    .send({ email, password: TEST_PASSWORD })
    .expect(201);

  enableCsrf(agent, response);
  return { userId: response.body.user.userId as string };
}

/**
 * Одобренный бренд для e2e: новая мастерская стартует в `DRAFT` и ждёт модерации.
 * Хелперы и фикстуры вызывают его сразу после `POST /api/shops`, чтобы проверять
 * сценарии витрины и заказов, а не сам допуск.
 */
export async function approveShop(app: INestApplication, shopId: string): Promise<void> {
  await app.get(PrismaService).shop.update({ where: { id: shopId }, data: { status: 'ACTIVE' } });
}

/** Вход уже зарегистрированного аккаунта: нужен для проверки cookie/логина. */
export async function loginUser(agent: Agent, email: string): Promise<TestSession> {
  const response = await agent
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD })
    .expect(200);

  enableCsrf(agent, response);
  return { userId: response.body.user.userId as string };
}

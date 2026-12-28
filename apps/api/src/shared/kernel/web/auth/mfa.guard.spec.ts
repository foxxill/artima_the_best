import type { ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../../config/index.js';
import { isDomainError } from '../../errors/domain-error.js';
import type { AuthenticatedRequest } from './auth.guard.js';
import { MfaGuard } from './mfa.guard.js';

function guard(required: boolean, enforced: readonly string[]): MfaGuard {
  const reflector = { getAllAndOverride: () => required } as unknown as Reflector;
  const config = { MFA_ENFORCED_ROLES: [...enforced] } as unknown as AppConfig;
  return new MfaGuard(reflector, config);
}

function context(request: Partial<AuthenticatedRequest>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => () => undefined,
    getClass: () => class {},
  } as unknown as ExecutionContext;
}

async function expectDomainError(promise: Promise<unknown>, code: string, status: number) {
  try {
    await promise;
    expect.unreachable(`ожидалась ошибка ${code}`);
  } catch (error) {
    expect(isDomainError(error)).toBe(true);
    if (isDomainError(error)) {
      expect(error.code).toBe(code);
      expect(error.httpStatus).toBe(status);
    }
  }
}

const admin = {
  userId: 'u1',
  email: 'admin@example.com',
  roles: ['ADMIN'],
  mfaEnabled: false,
};

describe('MfaGuard', () => {
  it('без декоратора не вмешивается в маршрут', () => {
    const request: Partial<AuthenticatedRequest> = { principal: admin };
    expect(guard(false, ['ADMIN']).canActivate(context(request))).toBe(true);
  });

  it('роль вне MFA_ENFORCED_ROLES проходит без 2FA (D-16)', () => {
    const request: Partial<AuthenticatedRequest> = {
      principal: { userId: 'u2', email: 'buyer@example.com', roles: ['BUYER'], mfaEnabled: false },
    };
    expect(guard(true, ['ADMIN', 'MODERATOR']).canActivate(context(request))).toBe(true);
  });

  it('обязательная роль без 2FA получает 403 MFA_REQUIRED', async () => {
    const request: Partial<AuthenticatedRequest> = { principal: admin };
    await expectDomainError(
      Promise.resolve().then(() => guard(true, ['ADMIN']).canActivate(context(request))),
      'MFA_REQUIRED',
      403,
    );
  });

  it('с включённой 2FA обязательная роль проходит', () => {
    const request: Partial<AuthenticatedRequest> = {
      principal: { ...admin, mfaEnabled: true },
    };
    expect(guard(true, ['ADMIN']).canActivate(context(request))).toBe(true);
  });

  it('роль команды бренда из request.shopAccess тоже проверяется', async () => {
    const request: Partial<AuthenticatedRequest> = {
      principal: { userId: 'u3', email: 'owner@example.com', roles: ['SELLER'], mfaEnabled: false },
      shopAccess: { shopId: 's1', role: 'SHOP_OWNER' },
    };
    await expectDomainError(
      Promise.resolve().then(() =>
        guard(true, ['SHOP_OWNER', 'SHOP_FINANCE']).canActivate(context(request)),
      ),
      'MFA_REQUIRED',
      403,
    );
  });

  it('без principal на закрытом маршруте — 401', async () => {
    await expectDomainError(
      Promise.resolve().then(() => guard(true, ['ADMIN']).canActivate(context({}))),
      'UNAUTHORIZED',
      401,
    );
  });
});
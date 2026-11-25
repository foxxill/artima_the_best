import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { isDomainError } from '../../errors/domain-error.js';
import { AuthGuard, type AuthenticatedRequest } from './auth.guard.js';
import { AccessTokenVerifier, type TokenVerification } from './principal.js';

class StubVerifier extends AccessTokenVerifier {
  constructor(private readonly result: TokenVerification) {
    super();
  }

  override async verify(): Promise<TokenVerification> {
    return this.result;
  }
}

function httpContext(request: Partial<AuthenticatedRequest>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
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

describe('AuthGuard', () => {
  it('без cookie отдаёт 401', async () => {
    const guard = new AuthGuard(new StubVerifier({ ok: false, reason: 'INVALID_TOKEN' }));

    await expectDomainError(guard.canActivate(httpContext({ cookies: {} })), 'UNAUTHORIZED', 401);
  });

  it('на неверный токен отдаёт 401', async () => {
    const guard = new AuthGuard(new StubVerifier({ ok: false, reason: 'INVALID_TOKEN' }));

    await expectDomainError(
      guard.canActivate(httpContext({ cookies: { access_token: 'broken' } })),
      'INVALID_TOKEN',
      401,
    );
  });

  it('на заблокированный аккаунт отдаёт 403', async () => {
    const guard = new AuthGuard(new StubVerifier({ ok: false, reason: 'ACCOUNT_BLOCKED' }));

    await expectDomainError(
      guard.canActivate(httpContext({ cookies: { access_token: 'valid' } })),
      'ACCOUNT_BLOCKED',
      403,
    );
  });

  it('кладёт principal в request', async () => {
    const principal = { userId: 'u1', email: 'anna@example.com', roles: ['BUYER'] };
    const guard = new AuthGuard(new StubVerifier({ ok: true, principal }));
    const request: Partial<AuthenticatedRequest> = { cookies: { access_token: 'valid' } };

    await expect(guard.canActivate(httpContext(request))).resolves.toBe(true);
    expect(request.principal).toEqual(principal);
  });
});

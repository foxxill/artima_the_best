import type { ExecutionContext } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { AccessTokenVerifier, type TokenVerification } from './principal.js';
import {
  OptionalAuthGuard,
  type OptionalAuthenticatedRequest,
} from './optional-auth.guard.js';

class StubVerifier extends AccessTokenVerifier {
  calls = 0;

  constructor(private readonly result: TokenVerification) {
    super();
  }

  override async verify(): Promise<TokenVerification> {
    this.calls += 1;
    return this.result;
  }
}

function httpContext(request: Partial<OptionalAuthenticatedRequest>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('OptionalAuthGuard', () => {
  it('без cookie пропускает анонима и не проверяет токен', async () => {
    const verifier = new StubVerifier({ ok: false, reason: 'INVALID_TOKEN' });
    const guard = new OptionalAuthGuard(verifier);
    const request: Partial<OptionalAuthenticatedRequest> = { cookies: {} };

    await expect(guard.canActivate(httpContext(request))).resolves.toBe(true);
    expect(request.principal).toBeUndefined();
    expect(verifier.calls).toBe(0);
  });

  it('валидный токен кладёт principal', async () => {
    const principal = { userId: 'u1', email: 'anna@example.com', roles: ['BUYER'] as const };
    const guard = new OptionalAuthGuard(new StubVerifier({ ok: true, principal }));
    const request: Partial<OptionalAuthenticatedRequest> = {
      cookies: { access_token: 'valid' },
    };

    await expect(guard.canActivate(httpContext(request))).resolves.toBe(true);
    expect(request.principal).toEqual(principal);
  });

  it('невалидный токен не ломает публичную выдачу', async () => {
    const guard = new OptionalAuthGuard(
      new StubVerifier({ ok: false, reason: 'INVALID_TOKEN' }),
    );
    const request: Partial<OptionalAuthenticatedRequest> = {
      cookies: { access_token: 'broken' },
    };

    await expect(guard.canActivate(httpContext(request))).resolves.toBe(true);
    expect(request.principal).toBeUndefined();
  });
});
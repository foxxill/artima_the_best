import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { HttpRequestLike } from '../http-types.js';
import { ACCESS_TOKEN_COOKIE } from './auth.constants.js';
import { AccessTokenVerifier, type AuthenticatedPrincipal } from './principal.js';

export interface OptionalAuthenticatedRequest extends HttpRequestLike {
  cookies?: Record<string, string | undefined>;
  principal?: AuthenticatedPrincipal;
}

/**
 * Аутентификация без требования входа: публичный эндпоинт должен работать и для
 * анонима. Нужна карточке товара, чтобы записать `VIEW` только вошедшему
 * пользователю (MVP §7.6), не делая выдачу приватной.
 */
@Injectable()
export class OptionalAuthGuard implements CanActivate {
  constructor(private readonly verifier: AccessTokenVerifier) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<OptionalAuthenticatedRequest>();
    const token = request.cookies?.[ACCESS_TOKEN_COOKIE];
    if (!token) {
      return true;
    }

    try {
      const verification = await this.verifier.verify(token);
      if (verification.ok) {
        request.principal = verification.principal;
      }
    } catch {
      // Публичная выдача не должна падать из-за просроченной/битой cookie.
    }
    return true;
  }
}
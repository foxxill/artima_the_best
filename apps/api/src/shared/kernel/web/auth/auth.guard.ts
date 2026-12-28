import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { DomainError } from '../../errors/domain-error.js';
import type { ShopAccess } from '../../shops/shop-access.port.js';
import type { HttpRequestLike } from '../http-types.js';
import { ACCESS_TOKEN_COOKIE } from './auth.constants.js';
import { AccessTokenVerifier, type AuthenticatedPrincipal } from './principal.js';

export interface AuthenticatedRequest extends HttpRequestLike {
  cookies?: Record<string, string | undefined>;
  principal?: AuthenticatedPrincipal;
  /** Роль в команде бренда: кладёт `ShopPermissionGuard` (этап 3.4). */
  shopAccess?: ShopAccess;
}

/**
 * Читает cookie, проверяет подпись и кладёт principal в request.
 * Никаких `if (dev)` в контроллерах: при переходе на настоящий вход меняется
 * только выдача токена (MVP §5).
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly verifier: AccessTokenVerifier) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = request.cookies?.[ACCESS_TOKEN_COOKIE];

    if (!token) {
      throw DomainError.unauthorized('UNAUTHORIZED', 'Требуется вход');
    }

    const verification = await this.verifier.verify(token);
    if (!verification.ok) {
      if (verification.reason === 'ACCOUNT_BLOCKED') {
        throw DomainError.forbidden('ACCOUNT_BLOCKED', 'Аккаунт заблокирован');
      }
      throw DomainError.unauthorized('INVALID_TOKEN', 'Токен недействителен или истёк');
    }

    request.principal = verification.principal;
    return true;
  }
}
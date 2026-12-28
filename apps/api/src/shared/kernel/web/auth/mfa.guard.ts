import { Inject, Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { APP_CONFIG, type AppConfig } from '../../config/index.js';
import { DomainError } from '../../errors/domain-error.js';
import type { AuthenticatedRequest } from './auth.guard.js';

export const MFA_REQUIRED_KEY = 'auth:mfa-required';

/**
 * Критичный маршрут требует 2FA, если роль аккаунта в списке `MFA_ENFORCED_ROLES`
 * (этап 3.5, `ACCF-04`, `D-16`). Без декоратора маршрут открыт как раньше.
 */
export const RequireMfa = () => SetMetadata(MFA_REQUIRED_KEY, true);

/**
 * Требование 2FA на критичных маршрутах (`/api/admin/*`, будущие `/api/studio/payouts`).
 * Роли берутся из principal (код роли API) и из `request.shopAccess` (роль команды
 * бренда, её кладёт `ShopPermissionGuard`). Если роль не в списке требований, маршрут
 * работает как раньше — `D-16` решает, кого обязать, флагом, а не кодом.
 */
@Injectable()
export class MfaGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const required =
      this.reflector.getAllAndOverride<boolean>(MFA_REQUIRED_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? false;
    if (!required) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const principal = request.principal;
    if (!principal) {
      throw DomainError.unauthorized('UNAUTHORIZED', 'Требуется вход');
    }

    const roles = [
      ...principal.roles,
      ...(request.shopAccess ? [request.shopAccess.role] : []),
    ];
    const enforced = roles.filter((role) => this.config.MFA_ENFORCED_ROLES.includes(role));
    if (enforced.length === 0 || principal.mfaEnabled) {
      return true;
    }

    throw DomainError.forbidden(
      'MFA_REQUIRED',
      'Для вашей роли обязательна двухфакторная проверка',
      { roles: enforced },
    );
  }
}
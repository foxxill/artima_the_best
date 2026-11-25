import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DomainError } from '../../errors/domain-error.js';
import type { AuthenticatedRequest } from './auth.guard.js';
import { ROLES_KEY } from './roles.decorator.js';

/**
 * Проверяет роли из токена. Владение ресурсом здесь не проверяется:
 * гард не знает, чей это `shopId` (baseline §10.1), это делает use-case.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required =
      this.reflector.getAllAndOverride<readonly string[]>(ROLES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? [];

    if (required.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const roles = request.principal?.roles ?? [];

    if (!required.some((role) => roles.includes(role))) {
      throw DomainError.forbidden('ROLE_REQUIRED', 'Недостаточно прав', { required: [...required] });
    }
    return true;
  }
}
import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { DomainError } from '../../errors/domain-error.js';
import type { AuthenticatedRequest } from './auth.guard.js';
import type { OptionalAuthenticatedRequest } from './optional-auth.guard.js';
import type { AuthenticatedPrincipal } from './principal.js';

/** Достаёт principal, положенный `AuthGuard`. Без гарда — 401, а не `undefined` в use-case. */
export const CurrentPrincipal = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedPrincipal => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.principal) {
      throw DomainError.unauthorized('UNAUTHORIZED', 'Требуется вход');
    }
    return request.principal;
  },
);

/** Для публичных эндпоинтов с `OptionalAuthGuard`: аноним — это `undefined`, не ошибка. */
export const CurrentPrincipalOptional = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedPrincipal | undefined => {
    const request = context.switchToHttp().getRequest<OptionalAuthenticatedRequest>();
    return request.principal;
  },
);
import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import type { Observable } from 'rxjs';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { AuthenticatedRequest } from '../../../shared/kernel/web/auth/auth.guard.js';
import { SystemStateService } from '../application/system-state.service.js';

/** Express-поля, которые нужны интерсептору сверх `HttpRequestLike`. */
interface MaintenanceRequest extends AuthenticatedRequest {
  method?: string;
  path?: string;
  url?: string;
}

/** Роли, которым обслуживание не мешает: они и включают режим. */
export const STAFF_ROLES = ['ADMIN', 'MODERATOR', 'EDITOR'] as const;

/** Маршруты, которые обязаны работать в обслуживании: вход персонала и сам статус. */
const EXEMPT_PATH_PREFIXES = ['/health', '/auth', '/system'] as const;

/** Чтение не блокируется: витрина должна показать «идёт обслуживание». */
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Режим обслуживания (этап 0.3 программы): изменяющие запросы получают
 * `503 MAINTENANCE_ACTIVE`, кроме staff и служебных маршрутов.
 *
 * Это интерсептор, а не guard: только после гардов известен principal, а без ролей нельзя
 * отличить staff от покупателя. Побочный эффект — проверка выполняется после авторизации,
 * поэтому `401/403` остаются приоритетнее `503`.
 */
@Injectable()
export class MaintenanceInterceptor implements NestInterceptor {
  constructor(private readonly system: SystemStateService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (context.getType() !== 'http') {
      return next.handle();
    }
    const request = context.switchToHttp().getRequest<MaintenanceRequest>();
    const method = (request.method ?? 'GET').toUpperCase();
    if (SAFE_METHODS.has(method)) {
      return next.handle();
    }

    const path = stripApiPrefix(request.path ?? request.url ?? '/');
    if (EXEMPT_PATH_PREFIXES.some((prefix) => path.startsWith(prefix))) {
      return next.handle();
    }

    const roles = request.principal?.roles ?? [];
    if (roles.some((role) => STAFF_ROLES.includes(role as (typeof STAFF_ROLES)[number]))) {
      return next.handle();
    }

    const active = await this.system.activeMaintenance(new Date());
    if (active) {
      throw new DomainError(
        'MAINTENANCE_ACTIVE',
        'Сервис на обслуживании, попробуйте позже',
        { endsAt: active.endsAt.toISOString(), message: active.message },
        503,
        { 'Retry-After': String(Math.max(1, Math.ceil((active.endsAt.getTime() - Date.now()) / 1000))) },
      );
    }
    return next.handle();
  }
}

/** Путь приходит с глобальным префиксом (`/api/...`) — сравнение идёт без него. */
function stripApiPrefix(path: string): string {
  const withoutQuery = path.split('?')[0] ?? '/';
  return withoutQuery.replace(/^\/api(?=\/|$)/, '') || '/';
}

import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { AppConfig } from '../config/index.js';
import { DomainError } from '../errors/domain-error.js';
import type { HttpRequestLike } from './http-types.js';

interface RateLimitRequest extends HttpRequestLike {
  method?: string;
  path?: string;
  ip?: string;
  body?: unknown;
}

interface Bucket {
  readonly name: string;
  readonly key: string;
  readonly limit: number;
  readonly windowMs: number;
}

interface Counter {
  count: number;
  resetAt: number;
}

interface Decision {
  readonly allowed: boolean;
  readonly retryAfterSeconds: number;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** Предел числа ключей в памяти процесса: дальше чистим словарь целиком. */
const MAX_KEYS = 10_000;

/**
 * Простой fixed-window rate limit в памяти процесса (без Redis и внешних зависимостей).
 * Счётчики живут на инстанс: при нескольких процессах лимит умножается на их число —
 * это осознанное ограничение Gate 2, см. `docs/SECURITY.md`.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly counters = new Map<string, Counter>();

  constructor(private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    if (!this.config.RATE_LIMIT_ENABLED) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RateLimitRequest>();
    const bucket = this.classify(request);
    const decision = this.hit(`${bucket.name}:${bucket.key}`, bucket.limit, bucket.windowMs);
    if (!decision.allowed) {
      throw new DomainError(
        'RATE_LIMITED',
        'Слишком много запросов, попробуйте позже',
        { retryAfterSeconds: decision.retryAfterSeconds },
        429,
        { 'retry-after': String(decision.retryAfterSeconds) },
      );
    }
    return true;
  }

  private classify(request: RateLimitRequest): Bucket {
    const method = (request.method ?? 'GET').toUpperCase();
    const path = (request.path ?? '').toLowerCase();
    const ip = request.ip ?? 'unknown';

    if (method === 'POST' && path.endsWith('/auth/login')) {
      return {
        name: 'login',
        key: `${ip}:${loginEmail(request.body)}`,
        limit: this.config.RATE_LIMIT_LOGIN_PER_MINUTE,
        windowMs: MINUTE_MS,
      };
    }
    // Второй фактор входа (`POST /auth/2fa/challenge`, этап 3.5) перебирают так же, как
    // пароль: тот же лимит и тот же счётчик, чтобы код нельзя было подобрать частотой.
    if (method === 'POST' && path.endsWith('/auth/2fa/challenge')) {
      return {
        name: 'login',
        key: `${ip}:mfa`,
        limit: this.config.RATE_LIMIT_LOGIN_PER_MINUTE,
        windowMs: MINUTE_MS,
      };
    }
    if (method === 'POST' && path.endsWith('/auth/register')) {
      return {
        name: 'register',
        key: ip,
        limit: this.config.RATE_LIMIT_REGISTER_PER_HOUR,
        windowMs: HOUR_MS,
      };
    }
    // Раздача файлов (`GET /api/media/files/*`) — обычная загрузка картинок страницы:
    // её считает только общий лимит, иначе галерея упиралась бы в лимит медиа.
    const isFileServing = method === 'GET' && path.includes('/media/files/');
    if (path.includes('/media') && !isFileServing) {
      return {
        name: 'media',
        key: ip,
        limit: this.config.RATE_LIMIT_MEDIA_PER_MINUTE,
        windowMs: MINUTE_MS,
      };
    }
    if (method === 'GET' && path.endsWith('/search')) {
      return {
        name: 'search',
        key: ip,
        limit: this.config.RATE_LIMIT_SEARCH_PER_MINUTE,
        windowMs: MINUTE_MS,
      };
    }
    // Визуальный поиск (этап 5.2): загрузка референса и выдача считаются как поиск —
    // каждый запрос может уйти в модель эмбеддингов.
    if (path.includes('/search/image')) {
      return {
        name: 'search',
        key: ip,
        limit: this.config.RATE_LIMIT_SEARCH_PER_MINUTE,
        windowMs: MINUTE_MS,
      };
    }
    return {
      name: 'global',
      key: ip,
      limit: this.config.RATE_LIMIT_GLOBAL_PER_MINUTE,
      windowMs: MINUTE_MS,
    };
  }

  private hit(key: string, limit: number, windowMs: number): Decision {
    const now = Date.now();
    this.prune(now);

    const existing = this.counters.get(key);
    if (!existing || existing.resetAt <= now) {
      this.counters.set(key, { count: 1, resetAt: now + windowMs });
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (existing.count >= limit) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }
    existing.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  }

  private prune(now: number): void {
    if (this.counters.size >= MAX_KEYS) {
      this.counters.clear();
      return;
    }
    if (this.counters.size < 200) {
      return;
    }
    for (const [key, counter] of this.counters) {
      if (counter.resetAt <= now) {
        this.counters.delete(key);
      }
    }
  }
}

function loginEmail(body: unknown): string {
  if (typeof body !== 'object' || body === null) {
    return '';
  }
  const email = (body as { email?: unknown }).email;
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

import { randomBytes } from 'node:crypto';
import type { AppConfig } from '../config/index.js';
import { CSRF_TOKEN_COOKIE } from './auth/auth.constants.js';
import type { HttpResponseLike, NextFunctionLike } from './http-types.js';

const CSRF_COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

interface CsrfCookieRequest {
  method?: string;
  cookies?: Record<string, string | undefined>;
}

/**
 * Гостю тоже нужен CSRF-токен: SPA читает cookie и шлёт её в заголовке при первом же
 * `POST`. Выдаём cookie только на безопасных методах, чтобы не спорить с
 * `setAuthCookies` в `login`/`register`/`refresh`, которые выставляют свой токен.
 */
export function csrfCookieMiddleware(config: AppConfig) {
  return (request: CsrfCookieRequest, response: HttpResponseLike, next: NextFunctionLike): void => {
    const method = (request.method ?? 'GET').toUpperCase();
    if (!SAFE_METHODS.has(method) || request.cookies?.[CSRF_TOKEN_COOKIE]) {
      next();
      return;
    }

    response.cookie(CSRF_TOKEN_COOKIE, randomBytes(32).toString('base64url'), {
      httpOnly: false,
      sameSite: 'lax',
      secure: config.COOKIE_SECURE,
      path: '/',
      maxAge: CSRF_COOKIE_MAX_AGE_MS,
      ...(config.COOKIE_DOMAIN ? { domain: config.COOKIE_DOMAIN } : {}),
    });
    next();
  };
}

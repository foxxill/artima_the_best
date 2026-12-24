import type { HttpRequestLike, NextFunctionLike } from './http-types.js';

/**
 * Базовые заголовки безопасности API (этап 7 «Демо v2»): без helmet и новых зависимостей.
 * CSP и HSTS выставляет reverse proxy — фронт и API на одном сайте (`docs/DEPLOYMENT.md` §5).
 */
export const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
} as const;

interface ResponseWithHeadersLike {
  setHeader(name: string, value: string): unknown;
}

/** Ставит заголовки на все ответы, включая ошибки: middleware подключается до гардов. */
export function securityHeadersMiddleware(
  _request: HttpRequestLike,
  response: ResponseWithHeadersLike,
  next: NextFunctionLike,
): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    response.setHeader(name, value);
  }
  next();
}
import type { AppConfig } from '../../../shared/kernel/config/index.js';
import { ACCESS_TOKEN_COOKIE } from '../../../shared/kernel/web/auth/auth.constants.js';
import type { CookieOptions, HttpResponseLike } from '../../../shared/kernel/web/http-types.js';

const TTL_UNITS_MS: Record<string, number> = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/** `7d` → миллисекунды. Формат уже проверен схемой конфига. */
export function parseTtlMs(ttl: string): number {
  const amount = Number.parseInt(ttl, 10);
  return amount * (TTL_UNITS_MS[ttl.slice(-1)] ?? 1_000);
}

/** Флаги cookie: `httpOnly` + `SameSite=Lax`, `Secure` в проде (baseline §10.1). */
export function authCookieOptions(config: AppConfig): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.COOKIE_SECURE,
    path: '/',
    ...(config.COOKIE_DOMAIN ? { domain: config.COOKIE_DOMAIN } : {}),
  };
}

export function setAuthCookie(response: HttpResponseLike, token: string, config: AppConfig): void {
  response.cookie(ACCESS_TOKEN_COOKIE, token, {
    ...authCookieOptions(config),
    maxAge: parseTtlMs(config.AUTH_ACCESS_TTL),
  });
}

export function clearAuthCookie(response: HttpResponseLike, config: AppConfig): void {
  // Флаги должны совпадать с установкой, иначе браузер оставит cookie.
  response.clearCookie(ACCESS_TOKEN_COOKIE, authCookieOptions(config));
}

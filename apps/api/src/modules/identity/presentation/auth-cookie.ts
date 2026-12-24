import type { AppConfig } from '../../../shared/kernel/config/index.js';
import {
  ACCESS_TOKEN_COOKIE,
  CSRF_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from '../../../shared/kernel/web/auth/auth.constants.js';
import type { CookieOptions, HttpResponseLike } from '../../../shared/kernel/web/http-types.js';
import { parseTtlMs } from '../domain/refresh-token.js';

const CSRF_COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export interface AuthCookies {
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly csrfToken?: string;
}

/** Общие флаги: `SameSite=Lax`, `Secure` в проде (baseline §10.1). */
function baseOptions(config: AppConfig): CookieOptions {
  return {
    sameSite: 'lax',
    secure: config.COOKIE_SECURE,
    ...(config.COOKIE_DOMAIN ? { domain: config.COOKIE_DOMAIN } : {}),
  };
}

/** Cookie входа: `httpOnly` + `SameSite=Lax`, `Secure` в проде. */
export function authCookieOptions(config: AppConfig): CookieOptions {
  return { ...baseOptions(config), httpOnly: true, path: '/' };
}

/** Refresh-токен не нужен вне `/api/auth/*` — сужаем path. */
function refreshCookieOptions(config: AppConfig): CookieOptions {
  return { ...baseOptions(config), httpOnly: true, path: `/${config.API_PREFIX}/auth` };
}

/** CSRF-cookie читает JS, поэтому `httpOnly: false` (double-submit). */
function csrfCookieOptions(config: AppConfig): CookieOptions {
  return {
    ...baseOptions(config),
    httpOnly: false,
    path: '/',
    maxAge: CSRF_COOKIE_MAX_AGE_MS,
  };
}

/** Полный набор после register/login/refresh: access + refresh + csrf. */
export function setAuthCookies(
  response: HttpResponseLike,
  cookies: AuthCookies,
  config: AppConfig,
): void {
  response.cookie(ACCESS_TOKEN_COOKIE, cookies.accessToken, {
    ...authCookieOptions(config),
    maxAge: parseTtlMs(config.JWT_ACCESS_TTL),
  });
  if (cookies.refreshToken) {
    response.cookie(REFRESH_TOKEN_COOKIE, cookies.refreshToken, {
      ...refreshCookieOptions(config),
      maxAge: parseTtlMs(config.JWT_REFRESH_TTL),
    });
  }
  if (cookies.csrfToken) {
    response.cookie(CSRF_TOKEN_COOKIE, cookies.csrfToken, csrfCookieOptions(config));
  }
}

/** Только access-cookie: нужно, когда роль выдана в текущей сессии (создание мастерской). */
export function setAuthCookie(response: HttpResponseLike, token: string, config: AppConfig): void {
  setAuthCookies(response, { accessToken: token }, config);
}

export function clearAuthCookies(response: HttpResponseLike, config: AppConfig): void {
  // Флаги должны совпадать с установкой, иначе браузер оставит cookie.
  response.clearCookie(ACCESS_TOKEN_COOKIE, authCookieOptions(config));
  response.clearCookie(REFRESH_TOKEN_COOKIE, refreshCookieOptions(config));
  response.clearCookie(CSRF_TOKEN_COOKIE, csrfCookieOptions(config));
}

/** Только access-cookie: точечная очистка без трогания сессии. */
export function clearAuthCookie(response: HttpResponseLike, config: AppConfig): void {
  response.clearCookie(ACCESS_TOKEN_COOKIE, authCookieOptions(config));
}


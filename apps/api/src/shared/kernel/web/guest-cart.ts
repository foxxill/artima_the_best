import { randomBytes } from 'node:crypto';
import type { AppConfig } from '../config/index.js';
import type { CookieOptions, HttpResponseLike } from './http-types.js';

/**
 * Гостевая корзина (этап 6.1, `CRT-05`): токен живёт в `httpOnly` cookie, в БД
 * хранится только его SHA-256 хеш. Cookie отдельная от `guest_session` визуального
 * поиска: у корзины свой срок жизни и своя очистка после слияния при входе.
 */
export const GUEST_CART_COOKIE = 'guest_cart';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,64}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

interface GuestCartRequest {
  cookies?: Record<string, string | undefined>;
}

/** Токен гостевой корзины из cookie; `null` — cookie нет или она битая. */
export function readGuestCartToken(request: GuestCartRequest): string | null {
  const value = request.cookies?.[GUEST_CART_COOKIE];
  return value !== undefined && TOKEN_PATTERN.test(value) ? value : null;
}

/** Выдаёт cookie гостевой корзины, если её ещё нет; возвращает токен. */
export function ensureGuestCartToken(
  request: GuestCartRequest,
  response: HttpResponseLike,
  config: AppConfig,
): string {
  const existing = readGuestCartToken(request);
  if (existing) {
    return existing;
  }
  const token = randomBytes(32).toString('base64url');
  response.cookie(GUEST_CART_COOKIE, token, guestCartCookieOptions(config));
  return token;
}

/** Снимает cookie после слияния корзины при входе. */
export function clearGuestCartCookie(response: HttpResponseLike, config: AppConfig): void {
  response.clearCookie(GUEST_CART_COOKIE, guestCartCookieOptions(config));
}

export function guestCartCookieOptions(config: AppConfig): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.COOKIE_SECURE,
    ...(config.COOKIE_DOMAIN ? { domain: config.COOKIE_DOMAIN } : {}),
    path: '/',
    maxAge: config.GUEST_SESSION_TTL_DAYS * DAY_MS,
  };
}

/** Срок жизни гостевой корзины: тот же `GUEST_SESSION_TTL_DAYS`, что у cookie. */
export function guestCartExpiresAt(config: AppConfig, now: Date = new Date()): Date {
  return new Date(now.getTime() + config.GUEST_SESSION_TTL_DAYS * DAY_MS);
}

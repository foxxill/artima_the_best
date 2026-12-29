import { randomUUID } from 'node:crypto';
import type { AppConfig } from '../config/index.js';
import type { CookieOptions, HttpResponseLike } from './http-types.js';

/**
 * Гостевая сессия (этап 5.2): анонимный визуальный поиск работает без входа, но
 * референс должен кому-то принадлежать. Cookie `httpOnly` + `SameSite=Lax` —
 * тот же профиль, что у cookie входа; идентификатор случаен и не связан с аккаунтом.
 */
export const GUEST_SESSION_COOKIE = 'guest_session';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;

interface GuestRequest {
  cookies?: Record<string, string | undefined>;
}

/** Идентификатор гостевой сессии из cookie; `null` — cookie нет или она битая. */
export function readGuestSessionId(request: GuestRequest): string | null {
  const value = request.cookies?.[GUEST_SESSION_COOKIE];
  return value !== undefined && UUID_PATTERN.test(value) ? value : null;
}

/** Выдаёт cookie гостевой сессии, если её ещё нет; возвращает идентификатор. */
export function ensureGuestSessionId(
  request: GuestRequest,
  response: HttpResponseLike,
  config: AppConfig,
): string {
  const existing = readGuestSessionId(request);
  if (existing) {
    return existing;
  }
  const sessionId = randomUUID();
  response.cookie(GUEST_SESSION_COOKIE, sessionId, guestSessionCookieOptions(config));
  return sessionId;
}

export function guestSessionCookieOptions(config: AppConfig): CookieOptions {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.COOKIE_SECURE,
    ...(config.COOKIE_DOMAIN ? { domain: config.COOKIE_DOMAIN } : {}),
    path: '/',
    maxAge: config.GUEST_SESSION_TTL_DAYS * DAY_MS,
  };
}

/**
 * Владелец приватного файла и референса у гостя: `guest:<sessionId>`.
 * `media.MediaAsset.ownerUserId` — строка без FK, поэтому префикс отделяет
 * гостевые файлы от пользовательских и не требует отдельной колонки.
 */
export function guestOwnerId(sessionId: string): string {
  return `guest:${sessionId}`;
}

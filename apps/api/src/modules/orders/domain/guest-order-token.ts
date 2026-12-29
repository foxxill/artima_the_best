import { createHash, randomBytes } from 'node:crypto';

/**
 * Токен magic-link гостевого заказа (этап 6.5, `ORD-05`): в письме уходит
 * случайная строка, в БД — только её SHA-256 хеш (`GuestOrderAccess.tokenHash`).
 */
export function generateGuestOrderToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashGuestOrderToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Формат токена из ссылки: тот же алфавит, что выдаёт `generateGuestOrderToken`. */
export function isGuestOrderToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{32,64}$/.test(value);
}

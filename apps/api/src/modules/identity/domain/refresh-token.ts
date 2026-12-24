import { createHash, randomBytes } from 'node:crypto';

const TTL_UNITS_MS: Record<string, number> = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 };

/** `30d` → миллисекунды. Формат уже проверен схемой конфига. */
export function parseTtlMs(ttl: string): number {
  const amount = Number.parseInt(ttl, 10);
  return amount * (TTL_UNITS_MS[ttl.slice(-1)] ?? 1_000);
}

/** Refresh-токен — непрозрачные 32 байта: в БД хранится только его sha256. */
export function createRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** CSRF-токен для double-submit cookie: читается JS и уходит в заголовке. */
export function createCsrfToken(): string {
  return randomBytes(32).toString('base64url');
}

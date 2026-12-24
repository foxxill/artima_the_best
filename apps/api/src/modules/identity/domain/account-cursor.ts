import type { AccountCursor } from './account.entity.js';

/** id аккаунта — uuid v7 в текстовом виде; формат проверяем от «подделанного» мусора. */
const CURSOR_ID_PATTERN = /^[0-9a-zA-Z_-]{8,64}$/;
const CURSOR_VERSION = 'v1';

/**
 * Курсор списка аккаунтов — base64url от `v1|createdAt|id` (этап 5 «Демо v2»).
 * Пара `(createdAt, id)` задаёт keyset-позицию в порядке `createdAt DESC, id DESC`.
 */
export function encodeAccountCursor(cursor: AccountCursor): string {
  return Buffer.from(
    `${CURSOR_VERSION}|${cursor.createdAt.toISOString()}|${cursor.id}`,
    'utf8',
  ).toString('base64url');
}

export function decodeAccountCursor(raw: string): AccountCursor | null {
  let decoded: string;
  try {
    decoded = Buffer.from(raw, 'base64url').toString('utf8');
  } catch {
    return null;
  }

  const parts = decoded.split('|');
  if (parts.length !== 3 || parts[0] !== CURSOR_VERSION) {
    return null;
  }
  const [, rawDate, id] = parts;
  if (!rawDate || !id || !CURSOR_ID_PATTERN.test(id)) {
    return null;
  }

  const createdAt = new Date(rawDate);
  return Number.isNaN(createdAt.getTime()) ? null : { createdAt, id };
}
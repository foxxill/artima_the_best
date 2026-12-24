import type { ModerationCursor } from './review.entity.js';

/** id отзыва — uuid v7 в текстовом виде; формат проверяем, чтобы курсор нельзя было «подделать» мусором. */
const CURSOR_ID_PATTERN = /^[0-9a-zA-Z_-]{8,64}$/;
const CURSOR_VERSION = 'v1';

/**
 * Курсор списка модерации — base64url от `v1|updatedAt|id` (этап 3 «Демо v2»).
 * Пара `(updatedAt, id)` задаёт keyset-позицию в порядке `updatedAt DESC, id DESC`.
 */
export function encodeModerationCursor(cursor: ModerationCursor): string {
  return Buffer.from(
    `${CURSOR_VERSION}|${cursor.updatedAt.toISOString()}|${cursor.id}`,
    'utf8',
  ).toString('base64url');
}

export function decodeModerationCursor(raw: string): ModerationCursor | null {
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

  const updatedAt = new Date(rawDate);
  return Number.isNaN(updatedAt.getTime()) ? null : { updatedAt, id };
}
import type { SellerReviewCursor } from './review.entity.js';

/** id отзыва — uuid v7 текстом; формат проверяем, чтобы курсор нельзя было «подделать» мусором. */
const CURSOR_ID_PATTERN = /^[0-9a-zA-Z_-]{8,64}$/;
const CURSOR_VERSION = 's1';

/**
 * Курсор списка отзывов бренда — base64url от `s1|createdAt|id` (этап 8 «Кабинеты v1»).
 * Пара `(createdAt, id)` задаёт keyset-позицию в порядке `createdAt DESC, id DESC`.
 */
export function encodeSellerReviewCursor(cursor: SellerReviewCursor): string {
  return Buffer.from(
    `${CURSOR_VERSION}|${cursor.createdAt.toISOString()}|${cursor.id}`,
    'utf8',
  ).toString('base64url');
}

export function decodeSellerReviewCursor(raw: string): SellerReviewCursor | null {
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

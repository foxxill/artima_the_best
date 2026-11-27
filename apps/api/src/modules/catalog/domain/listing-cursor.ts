/** Сортировки листинга: свежие (курсор по `publishedAt`) и цена (курсор по `priceFromMinor`). */
export type ListingSort = 'new' | 'price_asc' | 'price_desc';

export interface NewListingCursor {
  readonly sort: 'new';
  readonly publishedAt: Date;
  readonly id: string;
}

export interface PriceListingCursor {
  readonly sort: 'price_asc' | 'price_desc';
  readonly priceMinor: number;
  readonly id: string;
}

export type ListingCursor = NewListingCursor | PriceListingCursor;

/** id товара — uuid v7 в текстовом виде; формат проверяем, чтобы курсор нельзя было «подделать» мусором. */
const CURSOR_ID_PATTERN = /^[0-9a-zA-Z_-]{8,64}$/;
const CURSOR_VERSION = 'v2';

/**
 * Курсор листинга — base64url от `v2|sort|key|id`. Клиенту не нужно знать про составной ключ,
 * а версия оставляет место для будущих сортировок без ломки старых ссылок.
 */
export function encodeListingCursor(cursor: ListingCursor): string {
  const key = cursor.sort === 'new' ? cursor.publishedAt.toISOString() : String(cursor.priceMinor);
  return Buffer.from(
    `${CURSOR_VERSION}|${cursor.sort}|${key}|${cursor.id}`,
    'utf8',
  ).toString('base64url');
}

export function decodeListingCursor(raw: string): ListingCursor | null {
  let decoded: string;
  try {
    decoded = Buffer.from(raw, 'base64url').toString('utf8');
  } catch {
    return null;
  }

  const parts = decoded.split('|');

  if (parts[0] === CURSOR_VERSION) {
    if (parts.length !== 4) {
      return null;
    }
    const sort = parts[1];
    const key = parts[2];
    const id = parts[3];
    if (!isListingSort(sort) || !id || !key || !CURSOR_ID_PATTERN.test(id)) {
      return null;
    }

    if (sort === 'new') {
      const publishedAt = new Date(key);
      return Number.isNaN(publishedAt.getTime()) ? null : { sort, publishedAt, id };
    }

    const priceMinor = Number(key);
    if (!Number.isInteger(priceMinor) || priceMinor < 0) {
      return null;
    }
    return { sort, priceMinor, id };
  }

  // Legacy-курсор `publishedAt|id` (до v2) — это всегда сортировка «свежие».
  if (parts.length !== 2) {
    return null;
  }
  const [rawDate, id] = parts;
  if (!rawDate || !id || !CURSOR_ID_PATTERN.test(id)) {
    return null;
  }
  const publishedAt = new Date(rawDate);
  if (Number.isNaN(publishedAt.getTime())) {
    return null;
  }

  return { sort: 'new', publishedAt, id };
}

function isListingSort(value: string | undefined): value is ListingSort {
  return value === 'new' || value === 'price_asc' || value === 'price_desc';
}

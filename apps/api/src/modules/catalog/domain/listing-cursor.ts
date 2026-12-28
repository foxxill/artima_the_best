/**
 * Сортировки листинга (этап 4.2, `CAT-04`): «Рекомендуем» по умолчанию, свежие,
 * цена в обе стороны и быстрая отправка. Курсор хранит ключ своей сортировки.
 */
export type ListingSort =
  | 'recommended'
  | 'new'
  | 'price_asc'
  | 'price_desc'
  | 'fast_shipping';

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

/** «Рекомендуем»: продажи, затем свежесть публикации. */
export interface RecommendedListingCursor {
  readonly sort: 'recommended';
  readonly salesCount: number;
  readonly publishedAt: Date;
  readonly id: string;
}

/** «Быстрая отправка»: срок отправки, затем свежесть публикации. */
export interface FastShippingListingCursor {
  readonly sort: 'fast_shipping';
  readonly leadDays: number;
  readonly publishedAt: Date;
  readonly id: string;
}

export type ListingCursor =
  | NewListingCursor
  | PriceListingCursor
  | RecommendedListingCursor
  | FastShippingListingCursor;

/** id товара — uuid v7 в текстовом виде; формат проверяем, чтобы курсор нельзя было «подделать» мусором. */
const CURSOR_ID_PATTERN = /^[0-9a-zA-Z_-]{8,64}$/;
const CURSOR_VERSION = 'v2';
/** Составной ключ из трёх полей (продажи/срок + дата + id) — своя версия формата. */
const CURSOR_VERSION_COMPOSITE = 'v3';

/**
 * Курсор листинга — base64url от `v2|sort|key|id` (или `v3|sort|key|publishedAt|id`
 * для составных сортировок). Клиенту не нужно знать про составной ключ, а версия
 * оставляет место для будущих сортировок без ломки старых ссылок.
 */
export function encodeListingCursor(cursor: ListingCursor): string {
  if (cursor.sort === 'recommended' || cursor.sort === 'fast_shipping') {
    const key = cursor.sort === 'recommended' ? String(cursor.salesCount) : String(cursor.leadDays);
    return Buffer.from(
      `${CURSOR_VERSION_COMPOSITE}|${cursor.sort}|${key}|${cursor.publishedAt.toISOString()}|${cursor.id}`,
      'utf8',
    ).toString('base64url');
  }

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

  if (parts[0] === CURSOR_VERSION_COMPOSITE) {
    return decodeCompositeCursor(parts);
  }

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

    if (sort !== 'price_asc' && sort !== 'price_desc') {
      return null;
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

/** `v3|sort|key|publishedAt|id`: ключ — продажи или срок отправки. */
function decodeCompositeCursor(parts: readonly string[]): ListingCursor | null {
  if (parts.length !== 5) {
    return null;
  }
  const sort = parts[1];
  const key = parts[2];
  const rawDate = parts[3];
  const id = parts[4];
  if (!id || !key || !rawDate || !CURSOR_ID_PATTERN.test(id)) {
    return null;
  }
  if (sort !== 'recommended' && sort !== 'fast_shipping') {
    return null;
  }

  const publishedAt = new Date(rawDate);
  if (Number.isNaN(publishedAt.getTime())) {
    return null;
  }

  const numeric = Number(key);
  if (!Number.isInteger(numeric) || numeric < 0) {
    return null;
  }

  return sort === 'recommended'
    ? { sort, salesCount: numeric, publishedAt, id }
    : { sort, leadDays: numeric, publishedAt, id };
}

function isListingSort(value: string | undefined): value is ListingSort {
  return (
    value === 'recommended' ||
    value === 'new' ||
    value === 'price_asc' ||
    value === 'price_desc' ||
    value === 'fast_shipping'
  );
}

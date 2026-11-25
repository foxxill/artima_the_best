export interface ListingCursor {
  readonly publishedAt: Date;
  readonly id: string;
}

/** id товара — uuid v7 в текстовом виде; формат проверяем, чтобы курсор нельзя было «подделать» мусором. */
const CURSOR_ID_PATTERN = /^[0-9a-zA-Z_-]{8,64}$/;

/** Курсор листинга — base64url от `publishedAt|id`: клиенту не нужно знать про составной ключ. */
export function encodeListingCursor(cursor: ListingCursor): string {
  return Buffer.from(`${cursor.publishedAt.toISOString()}|${cursor.id}`, 'utf8').toString('base64url');
}

export function decodeListingCursor(raw: string): ListingCursor | null {
  let decoded: string;
  try {
    decoded = Buffer.from(raw, 'base64url').toString('utf8');
  } catch {
    return null;
  }

  const separator = decoded.lastIndexOf('|');
  if (separator <= 0) {
    return null;
  }

  const publishedAt = new Date(decoded.slice(0, separator));
  const id = decoded.slice(separator + 1);
  if (Number.isNaN(publishedAt.getTime()) || !CURSOR_ID_PATTERN.test(id)) {
    return null;
  }

  return { publishedAt, id };
}

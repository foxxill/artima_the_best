import { describe, expect, it } from 'vitest';
import { decodeListingCursor, encodeListingCursor } from './listing-cursor.js';

describe('listing cursor', () => {
  it('переживает кодирование и декодирование', () => {
    const cursor = { publishedAt: new Date('2026-02-03T10:20:30.400Z'), id: '0199a0b1-c2d3-7456-8899-aabbccddeeff' };

    const decoded = decodeListingCursor(encodeListingCursor(cursor));

    expect(decoded?.id).toBe(cursor.id);
    expect(decoded?.publishedAt.toISOString()).toBe(cursor.publishedAt.toISOString());
  });

  it('не падает на мусоре и возвращает null', () => {
    expect(decodeListingCursor('')).toBeNull();
    expect(decodeListingCursor('not-a-cursor')).toBeNull();
    expect(decodeListingCursor(Buffer.from('без-разделителя', 'utf8').toString('base64url'))).toBeNull();
    expect(decodeListingCursor(Buffer.from('2026-02-03T10:20:30.400Z|x', 'utf8').toString('base64url'))).toBeNull();
  });

  it('не принимает курсор с невалидной датой', () => {
    const raw = Buffer.from('не-дата|0199a0b1-c2d3-7456', 'utf8').toString('base64url');

    expect(decodeListingCursor(raw)).toBeNull();
  });
});

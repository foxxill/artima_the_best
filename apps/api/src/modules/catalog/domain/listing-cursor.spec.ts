import { describe, expect, it } from 'vitest';
import { decodeListingCursor, encodeListingCursor } from './listing-cursor.js';

const ID = '0199a0b1-c2d3-7456-8899-aabbccddeeff';

describe('listing cursor', () => {
  it('переживает кодирование и декодирование для сортировки «свежие»', () => {
    const cursor = {
      sort: 'new' as const,
      publishedAt: new Date('2026-02-03T10:20:30.400Z'),
      id: ID,
    };

    const decoded = decodeListingCursor(encodeListingCursor(cursor));

    expect(decoded).toMatchObject({ sort: 'new', id: ID });
    expect(decoded?.sort === 'new' ? decoded.publishedAt.toISOString() : null).toBe(
      cursor.publishedAt.toISOString(),
    );
  });

  it('кодирует цену и направление сортировки', () => {
    for (const sort of ['price_asc', 'price_desc'] as const) {
      const decoded = decodeListingCursor(encodeListingCursor({ sort, priceMinor: 120_000, id: ID }));
      expect(decoded).toEqual({ sort, priceMinor: 120_000, id: ID });
    }
  });

  it('понимает legacy-курсор `publishedAt|id` как «свежие»', () => {
    const raw = Buffer.from(`2026-02-03T10:20:30.400Z|${ID}`, 'utf8').toString('base64url');

    const decoded = decodeListingCursor(raw);

    expect(decoded?.sort).toBe('new');
    expect(decoded?.id).toBe(ID);
  });

  it('не падает на мусоре и возвращает null', () => {
    expect(decodeListingCursor('')).toBeNull();
    expect(decodeListingCursor('not-a-cursor')).toBeNull();
    expect(decodeListingCursor(Buffer.from('без-разделителя', 'utf8').toString('base64url'))).toBeNull();
    expect(decodeListingCursor(Buffer.from('2026-02-03T10:20:30.400Z|x', 'utf8').toString('base64url'))).toBeNull();
    expect(
      decodeListingCursor(Buffer.from(`v2|new|2026-02-03T10:20:30.400Z|${ID}|лишнее`, 'utf8').toString('base64url')),
    ).toBeNull();
  });

  it('не принимает курсор с невалидной датой', () => {
    const raw = Buffer.from(`не-дата|${ID}`, 'utf8').toString('base64url');

    expect(decodeListingCursor(raw)).toBeNull();
  });

  it('не принимает неизвестную сортировку или отрицательную цену', () => {
    const unknownSort = Buffer.from(`v2|popular|100|${ID}`, 'utf8').toString('base64url');
    const negativePrice = Buffer.from(`v2|price_asc|-1|${ID}`, 'utf8').toString('base64url');
    const badPrice = Buffer.from(`v2|price_asc|abc|${ID}`, 'utf8').toString('base64url');

    expect(decodeListingCursor(unknownSort)).toBeNull();
    expect(decodeListingCursor(negativePrice)).toBeNull();
    expect(decodeListingCursor(badPrice)).toBeNull();
  });

  it('кодирует составной курсор «Рекомендуем»: продажи, дата, id', () => {
    const cursor = {
      sort: 'recommended' as const,
      salesCount: 7,
      publishedAt: new Date('2026-02-03T10:20:30.400Z'),
      id: ID,
    };

    const decoded = decodeListingCursor(encodeListingCursor(cursor));

    expect(decoded).toEqual(cursor);
  });

  it('кодирует составной курсор «Быстрая отправка»: срок, дата, id', () => {
    const cursor = {
      sort: 'fast_shipping' as const,
      leadDays: 3,
      publishedAt: new Date('2026-02-03T10:20:30.400Z'),
      id: ID,
    };

    const decoded = decodeListingCursor(encodeListingCursor(cursor));

    expect(decoded).toEqual(cursor);
  });

  it('не принимает составной курсор с мусором и чужой версией', () => {
    const badKey = Buffer.from(
      `v3|recommended|abc|2026-02-03T10:20:30.400Z|${ID}`,
      'utf8',
    ).toString('base64url');
    const badDate = Buffer.from(`v3|fast_shipping|3|не-дата|${ID}`, 'utf8').toString('base64url');
    const badSort = Buffer.from(
      `v3|new|3|2026-02-03T10:20:30.400Z|${ID}`,
      'utf8',
    ).toString('base64url');
    const shortParts = Buffer.from(`v3|recommended|3|${ID}`, 'utf8').toString('base64url');

    expect(decodeListingCursor(badKey)).toBeNull();
    expect(decodeListingCursor(badDate)).toBeNull();
    expect(decodeListingCursor(badSort)).toBeNull();
    expect(decodeListingCursor(shortParts)).toBeNull();
  });

  it('не принимает составную сортировку в формате v2', () => {
    const raw = Buffer.from(`v2|recommended|3|${ID}`, 'utf8').toString('base64url');

    expect(decodeListingCursor(raw)).toBeNull();
  });
});

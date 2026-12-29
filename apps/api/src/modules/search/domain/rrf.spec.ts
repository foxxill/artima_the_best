import { describe, expect, it } from 'vitest';
import { mergeHybridResults } from './rrf.js';
import type { SearchRow } from './search-result.entity.js';

function row(productId: string, publishedAt: Date | null = null): SearchRow {
  return {
    productId,
    shopId: 'shop-1',
    title: productId,
    slug: productId,
    priceFromMinor: 100_000,
    imageUrls: [],
    imageThumbUrls: [],
    publishedAt,
    score: 0,
  };
}

describe('mergeHybridResults', () => {
  it('товар из обоих списков поднимается выше товаров из одного', () => {
    const merged = mergeHybridResults(
      [row('a'), row('b')],
      [row('b'), row('c')],
      10,
    );

    expect(merged.map((item) => item.productId)).toEqual(['b', 'a', 'c']);
    expect(merged[0]?.score).toBeGreaterThan(merged[1]?.score ?? 0);
  });

  it('дубли схлопываются и обрезаются по limit', () => {
    const merged = mergeHybridResults([row('a'), row('b')], [row('a'), row('b')], 1);

    expect(merged).toHaveLength(1);
    expect(merged[0]?.productId).toBe('a');
  });

  it('при равной оценке свежий товар выше, затем — по id', () => {
    const older = new Date('2026-01-01T00:00:00.000Z');
    const newer = new Date('2026-02-01T00:00:00.000Z');

    const merged = mergeHybridResults([row('old', older)], [row('new', newer)], 10);

    expect(merged.map((item) => item.productId)).toEqual(['new', 'old']);
  });
});

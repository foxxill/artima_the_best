import { describe, expect, it } from 'vitest';
import { averageNdcg, ndcgAtK } from './ndcg.js';

describe('ndcgAtK', () => {
  it('идеальная выдача даёт 1', () => {
    expect(ndcgAtK(['p1', 'p2', 'p3'], ['p1', 'p2', 'p3'])).toBeCloseTo(1, 6);
  });

  it('перевёрнутый порядок ниже идеального, но больше нуля', () => {
    const value = ndcgAtK(['p3', 'p2', 'p1'], ['p1', 'p2', 'p3']);
    expect(value).toBeGreaterThan(0);
    expect(value).toBeLessThan(1);
  });

  it('пустая выдача или пустая разметка — 0', () => {
    expect(ndcgAtK([], ['p1'])).toBe(0);
    expect(ndcgAtK(['p1'], [])).toBe(0);
  });

  it('учитывает только первые k позиций', () => {
    const value = ndcgAtK(['x', 'x', 'p1'], ['p1'], 2);
    expect(value).toBe(0);
  });
});

describe('averageNdcg', () => {
  it('усредняет размеченные запросы и игнорирует пустые', () => {
    const value = averageNdcg([
      { actualIds: ['p1'], expectedIds: ['p1'] },
      { actualIds: ['p2'], expectedIds: ['p1'] },
      { actualIds: ['p3'], expectedIds: [] },
    ]);
    expect(value).toBeCloseTo(0.5, 6);
  });

  it('без разметки — null', () => {
    expect(averageNdcg([{ actualIds: ['p1'], expectedIds: [] }])).toBeNull();
  });
});

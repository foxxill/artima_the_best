import { describe, expect, it } from 'vitest';
import {
  buildBrandShares,
  concentrationShare,
  newBrandShare,
  share,
} from './search-quality.js';

describe('share', () => {
  it('считает долю и не делит на ноль', () => {
    expect(share(1, 4)).toBe(0.25);
    expect(share(0, 0)).toBe(0);
    expect(share(5, 4)).toBe(1);
  });
});

describe('concentrationShare', () => {
  it('доля топ-10 % брендов в показах', () => {
    // 10 брендов по 10 показов → топ-10 % = один бренд = 10 из 100.
    const counts = Array.from({ length: 10 }, () => 10);
    expect(concentrationShare(counts)).toBeCloseTo(0.1, 6);
  });

  it('один бренд — концентрация 1, пусто — 0', () => {
    expect(concentrationShare([5])).toBe(1);
    expect(concentrationShare([])).toBe(0);
  });
});

describe('buildBrandShares и newBrandShare', () => {
  it('сортирует по показам и помечает новые бренды', () => {
    const shares = buildBrandShares(
      new Map([
        ['old', 30],
        ['new', 10],
      ]),
      new Set(['new']),
    );

    expect(shares.map((entry) => entry.shopId)).toEqual(['old', 'new']);
    expect(shares[0]?.share).toBeCloseTo(0.75, 6);
    expect(shares[1]?.isNewBrand).toBe(true);
    expect(newBrandShare(shares)).toBeCloseTo(0.25, 6);
  });

  it('без показов доля новых брендов — 0', () => {
    expect(newBrandShare([])).toBe(0);
  });
});

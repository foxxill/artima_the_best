import { describe, expect, it } from 'vitest';
import {
  applyFairExposure,
  FAIR_EXPOSURE_BRAND_LIMIT,
  FAIR_EXPOSURE_CONSECUTIVE_LIMIT,
  FAIR_EXPOSURE_TOP_WINDOW,
} from './fair-exposure.js';

interface Row {
  readonly id: string;
  readonly shopId: string;
}

function rows(spec: readonly (readonly [string, number])[]): Row[] {
  const result: Row[] = [];
  for (const [shopId, count] of spec) {
    for (let index = 0; index < count; index += 1) {
      result.push({ id: `${shopId}-${index}`, shopId });
    }
  }
  return result;
}

/** Максимальная серия подряд одного бренда в первых `limit` позициях. */
function maxStreak(list: readonly Row[], limit = list.length): number {
  let best = 0;
  let current = 0;
  let last = '';
  for (const row of list.slice(0, limit)) {
    current = row.shopId === last ? current + 1 : 1;
    last = row.shopId;
    best = Math.max(best, current);
  }
  return best;
}

function countIn(list: readonly Row[], shopId: string, limit: number): number {
  return list.slice(0, limit).filter((row) => row.shopId === shopId).length;
}

describe('applyFairExposure: ограничения по бренду (CAT-07, AI-F20)', () => {
  it('6 товаров одного бренда: не больше 2 подряд и 4 в топ-24', () => {
    const others = Array.from({ length: 24 }, (_, index) => [`other-${index}`, 1] as const);
    const input = rows([['a', 6], ...others]);

    const result = applyFairExposure(input);

    expect(result).toHaveLength(input.length);
    expect(maxStreak(result, FAIR_EXPOSURE_TOP_WINDOW)).toBeLessThanOrEqual(
      FAIR_EXPOSURE_CONSECUTIVE_LIMIT,
    );
    expect(countIn(result, 'a', FAIR_EXPOSURE_TOP_WINDOW)).toBeLessThanOrEqual(
      FAIR_EXPOSURE_BRAND_LIMIT,
    );
    // Порядок остальных товаров сохранён: «a» уступает место другим брендам, хвост — в конце.
    expect(result.slice(0, 3).map((row) => row.shopId)).toEqual(['a', 'a', 'other-0']);
    expect(
      result
        .slice(FAIR_EXPOSURE_TOP_WINDOW, FAIR_EXPOSURE_TOP_WINDOW + 4)
        .every((row) => row.shopId === 'a'),
    ).toBe(true);
  });

  it('не больше 4 товаров бренда в топ-24, даже если они не идут подряд', () => {
    const others = Array.from({ length: 20 }, (_, index) => [`other-${index}`, 1] as const);
    const input = rows([
      ['a', 2],
      ['b', 1],
      ['a', 2],
      ['c', 1],
      ['a', 2],
      ['d', 1],
      ...others,
    ]);

    const result = applyFairExposure(input);

    expect(countIn(result, 'a', FAIR_EXPOSURE_TOP_WINDOW)).toBe(FAIR_EXPOSURE_BRAND_LIMIT);
    expect(result).toHaveLength(input.length);
  });

  it('поиск по названию бренда ограничения не применяет', () => {
    const input = rows([['a', 6]]);

    const result = applyFairExposure(input, { skipBrandCaps: true });

    expect(result.map((row) => row.id)).toEqual(input.map((row) => row.id));
  });

  it('режим наличия не штрафуется: порядок одинаков для любых товаров', () => {
    const input = rows([
      ['a', 1],
      ['b', 1],
      ['c', 1],
    ]);

    expect(applyFairExposure(input).map((row) => row.id)).toEqual(['a-0', 'b-0', 'c-0']);
  });
});

describe('applyFairExposure: квота новых брендов', () => {
  it('поднимает новые бренды в топ-24 до квоты 15–20 %', () => {
    const oldBrands = Array.from({ length: 12 }, (_, index) => [`old-${index}`, 2] as const);
    const input = rows([...oldBrands, ['new-1', 1], ['new-2', 1]]);
    const newBrands = new Set(['new-1', 'new-2']);

    const result = applyFairExposure(input, { newBrandShopIds: newBrands });

    const inTop = result
      .slice(0, FAIR_EXPOSURE_TOP_WINDOW)
      .filter((row) => newBrands.has(row.shopId));
    // ceil(0.15 × 24) = 4, но новых брендов всего два — поднимаются оба.
    expect(inTop).toHaveLength(2);
    expect(result).toHaveLength(input.length);
    expect(maxStreak(result, FAIR_EXPOSURE_TOP_WINDOW)).toBeLessThanOrEqual(
      FAIR_EXPOSURE_CONSECUTIVE_LIMIT,
    );
  });

  it('не добавляет новых брендов сверх квоты и не трогает выдачу без них', () => {
    const input = rows([
      ['old-1', 2],
      ['old-2', 2],
    ]);

    const result = applyFairExposure(input, { newBrandShopIds: new Set(['new-1']) });

    expect(result.map((row) => row.id)).toEqual(input.map((row) => row.id));
  });

  it('короткая выдача: квота не выдумывает товары', () => {
    const input = rows([
      ['old-1', 2],
      ['new-1', 1],
    ]);

    const result = applyFairExposure(input, { newBrandShopIds: new Set(['new-1']) });

    expect(result).toHaveLength(3);
    expect(result.some((row) => row.shopId === 'new-1')).toBe(true);
  });
});

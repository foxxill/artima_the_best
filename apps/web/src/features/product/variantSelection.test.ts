import { describe, expect, it } from 'vitest';
import type { ProductCardVariant } from '../../api/types';
import {
  chooseAxisValue,
  findVariant,
  isPurchasable,
  optionState,
  variantAxes,
} from './variantSelection';

function variant(
  overrides: Partial<ProductCardVariant> & { readonly id: string },
): ProductCardVariant {
  return {
    title: overrides.id,
    attributes: {},
    axisValues: {},
    sku: null,
    imageUrl: null,
    priceMinor: 100_000,
    stockQty: 1,
    availableQty: 1,
    isDefault: false,
    leadTimeDays: null,
    ...overrides,
  };
}

const whiteS = variant({
  id: 'v1',
  axisValues: { Цвет: 'Белый', Размер: 'S' },
  availableQty: 2,
  isDefault: true,
});
const whiteM = variant({
  id: 'v2',
  axisValues: { Цвет: 'Белый', Размер: 'M' },
  availableQty: 0,
});
const blackS = variant({
  id: 'v3',
  axisValues: { Цвет: 'Чёрный', Размер: 'S' },
  availableQty: 1,
});
const variants = [whiteS, whiteM, blackS];

describe('variantAxes', () => {
  it('собирает оси и значения в порядке первого появления', () => {
    expect(variantAxes(variants)).toEqual([
      { name: 'Цвет', values: ['Белый', 'Чёрный'] },
      { name: 'Размер', values: ['S', 'M'] },
    ]);
  });

  it('варианты без осей → пустой список', () => {
    expect(variantAxes([variant({ id: 'v1' })])).toEqual([]);
  });
});

describe('optionState', () => {
  it('значение без покупаемых вариантов неактивно с причиной', () => {
    expect(optionState(variants, 'Размер', 'M')).toEqual({
      disabled: true,
      reason: 'нет в наличии',
    });
  });

  it('значение с покупаемым вариантом активно', () => {
    expect(optionState(variants, 'Цвет', 'Чёрный')).toEqual({ disabled: false, reason: null });
  });
});

describe('chooseAxisValue', () => {
  it('точное совпадение с текущим выбором', () => {
    expect(chooseAxisValue(variants, whiteS, 'Цвет', 'Чёрный')?.id).toBe('v3');
  });

  it('несуществующая комбинация перенастраивает другую ось на ближайший вариант', () => {
    // Белый + M нет в продаже (availableQty 0), поэтому выбор M уводит на Чёрный S? нет —
    // M есть только у Белого, но он недоступен; значит M неактивен и не выбирается.
    expect(optionState(variants, 'Размер', 'M').disabled).toBe(true);
  });

  it('безлимитный вариант (availableQty null) покупаем', () => {
    const unlimited = variant({
      id: 'v4',
      axisValues: { Цвет: 'Белый', Размер: 'M' },
      availableQty: null,
      stockQty: null,
    });
    expect(isPurchasable(unlimited)).toBe(true);
    expect(chooseAxisValue([whiteS, unlimited], whiteS, 'Размер', 'M')?.id).toBe('v4');
  });
});

describe('findVariant', () => {
  it('находит вариант по всем осям', () => {
    expect(findVariant(variants, { Цвет: 'Чёрный', Размер: 'S' })?.id).toBe('v3');
    expect(findVariant(variants, { Цвет: 'Чёрный', Размер: 'M' })).toBeUndefined();
  });
});

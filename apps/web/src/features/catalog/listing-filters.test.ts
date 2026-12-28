import { describe, expect, it } from 'vitest';
import {
  parseAttributes,
  parseAvailability,
  parseTags,
  productsCountLabel,
  readSort,
} from './listing-filters';

describe('listing-filters', () => {
  it('сортировка по умолчанию — «Рекомендуем», неизвестная не ломает страницу', () => {
    expect(readSort(null)).toBe('recommended');
    expect(readSort('popular')).toBe('recommended');
    expect(readSort('fast_shipping')).toBe('fast_shipping');
    expect(readSort('price_desc')).toBe('price_desc');
  });

  it('режимы наличия: CSV без регистра, неизвестные отбрасываются', () => {
    expect(parseAvailability('in_stock,MADE_TO_ORDER,unknown')).toEqual([
      'IN_STOCK',
      'MADE_TO_ORDER',
    ]);
    expect(parseAvailability(null)).toEqual([]);
  });

  it('теги нормализуются в нижний регистр', () => {
    expect(parseTags('Лимит, кастом ,')).toEqual(['лимит', 'кастом']);
  });

  it('характеристики читаются из повторяющихся attr[<код>]', () => {
    const params = new URLSearchParams([
      ['attr[material]', 'hlopok'],
      ['attr[material]', 'len'],
      ['attr[god]', '2020..2022'],
      ['brand', 'anna'],
    ]);

    expect(parseAttributes(params)).toEqual({
      material: ['hlopok', 'len'],
      god: ['2020..2022'],
    });
  });

  it('счётчик товаров склоняется по-русски', () => {
    expect(productsCountLabel(1)).toBe('1 товар');
    expect(productsCountLabel(2)).toBe('2 товара');
    expect(productsCountLabel(5)).toBe('5 товаров');
    expect(productsCountLabel(11)).toBe('11 товаров');
    expect(productsCountLabel(21)).toBe('21 товар');
    expect(productsCountLabel(0)).toBe('0 товаров');
  });
});

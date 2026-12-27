import { describe, expect, it } from 'vitest';
import { listProductsQuerySchema } from './list-products.query.js';

describe('listProductsQuerySchema', () => {
  it('ставит limit = 24 и inStock = false по умолчанию', () => {
    const parsed = listProductsQuerySchema.parse({});

    expect(parsed.limit).toBe(24);
    expect(parsed.inStock).toBe('false');
    expect(parsed.category).toBeUndefined();
    expect(parsed.shop).toBeUndefined();
  });

  it('приводит числа из query-строки', () => {
    const parsed = listProductsQuerySchema.parse({
      minPriceMinor: '10000',
      maxPriceMinor: '50000',
      limit: '12',
      inStock: 'true',
      category: ' pledy ',
      shop: ' masterskaya-1 ',
    });

    expect(parsed).toMatchObject({
      minPriceMinor: 10000,
      maxPriceMinor: 50000,
      limit: 12,
      inStock: 'true',
      category: 'pledy',
      shop: 'masterskaya-1',
    });
  });

  it('отклоняет перевёрнутый диапазон цен и limit больше 48', () => {
    expect(() =>
      listProductsQuerySchema.parse({ minPriceMinor: '50000', maxPriceMinor: '10000' }),
    ).toThrow(/minPriceMinor/);
    expect(() => listProductsQuerySchema.parse({ limit: '49' })).toThrow();
  });

  it('раскладывает литеральные ключи attr[<код>] в attributes (Express 5 simple parser)', () => {
    const parsed = listProductsQuerySchema.parse({
      'attr[material]': 'hlopok',
      'attr[razmer]': ['m', 'l'],
      shop: ' masterskaya-1 ',
    });

    expect(parsed.attributes).toEqual({ material: ['hlopok'], razmer: ['m', 'l'] });
    expect(parsed.shop).toBe('masterskaya-1');
  });

  it('поддерживает вложенный attr и объединяет его с литеральными ключами', () => {
    const parsed = listProductsQuerySchema.parse({
      attr: { material: 'hlopok' },
      'attr[cvet]': 'belyj',
    });

    expect(parsed.attributes).toEqual({ material: ['hlopok'], cvet: ['belyj'] });
  });

  it('без фильтров отдаёт пустой attributes и не ломает остальные параметры', () => {
    const parsed = listProductsQuerySchema.parse({ 'attr[]': 'x', category: 'pledy' });

    expect(parsed.attributes).toEqual({});
    expect(parsed.category).toBe('pledy');
  });

  it('отклоняет слишком длинный код и пустой массив значений', () => {
    expect(() => listProductsQuerySchema.parse({ [`attr[${'a'.repeat(61)}]`]: 'x' })).toThrow();
    expect(() => listProductsQuerySchema.parse({ attr: { material: [] } })).toThrow();
  });
});

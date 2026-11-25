import { describe, expect, it } from 'vitest';
import { createShopSchema, updateShopSchema } from './shop.dto.js';

describe('createShopSchema', () => {
  it('обрезает пробелы и приводит slug к нижнему регистру', () => {
    const parsed = createShopSchema.parse({
      name: '  Мастерская Анны  ',
      slug: '  Anna-Shop  ',
    });

    expect(parsed.name).toBe('Мастерская Анны');
    expect(parsed.slug).toBe('anna-shop');
    expect(parsed.shippingPriceMinor).toBe(0);
    expect(parsed.pickupAvailable).toBe(true);
  });

  it('отклоняет slug, который не пройдёт CHECK в БД', () => {
    expect(() => createShopSchema.parse({ name: 'Тест', slug: 'мастерская' })).toThrow();
    expect(() => createShopSchema.parse({ name: 'Тест', slug: 'ab' })).toThrow();
  });

  it('превращает пустое описание в null', () => {
    const parsed = createShopSchema.parse({ name: 'Тест', slug: 'test-shop', description: '   ' });

    expect(parsed.description).toBeNull();
  });

  it('требует домен и точку в logoUrl', () => {
    expect(() =>
      createShopSchema.parse({ name: 'Тест', slug: 'test-shop', logoUrl: 'not-a-url' }),
    ).toThrow();
  });
});

describe('updateShopSchema', () => {
  it('требует хотя бы одно поле', () => {
    expect(() => updateShopSchema.parse({})).toThrow();
  });

  it('принимает null как очистку поля', () => {
    expect(updateShopSchema.parse({ city: null }).city).toBeNull();
  });

  it('проверяет неотрицательную цену доставки', () => {
    expect(() => updateShopSchema.parse({ shippingPriceMinor: -1 })).toThrow();
  });
});

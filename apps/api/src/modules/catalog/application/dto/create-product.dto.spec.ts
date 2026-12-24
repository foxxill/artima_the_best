import { describe, expect, it } from 'vitest';
import { createProductSchema } from './create-product.dto.js';

const base = {
  categoryId: '0199a0b1-c2d3-7456-8899-aabbccddeeff',
  slug: '  Pled-Merinos  ',
  title: '  Плед из мериноса  ',
  description: 'Тёплый плед крупной вязки из шерсти мериноса.',
  variants: [{ title: '  Серый 130x170 ', priceMinor: 450000, stockQty: 3 }],
};

describe('createProductSchema', () => {
  it('нормализует slug, обрезает пробелы и ставит дефолты', () => {
    const parsed = createProductSchema.parse(base);

    expect(parsed.slug).toBe('pled-merinos');
    expect(parsed.title).toBe('Плед из мериноса');
    expect(parsed.variants[0]?.title).toBe('Серый 130x170');
    expect(parsed.variants[0]?.stockQty).toBe(3);
    expect(parsed.variants[0]?.attributes).toEqual({});
    expect(parsed.materials).toEqual([]);
    expect(parsed.imageUrls).toEqual([]);
  });

  it('принимает безлимит как stockQty: null и отклоняет отрицательный остаток', () => {
    expect(
      createProductSchema.parse({
        ...base,
        variants: [{ title: 'На заказ', priceMinor: 100000, stockQty: null }],
      }).variants[0]?.stockQty,
    ).toBeNull();

    expect(() =>
      createProductSchema.parse({
        ...base,
        variants: [{ title: 'Минус', priceMinor: 100000, stockQty: -1 }],
      }),
    ).toThrow();
  });

  it('отклоняет slug, который не пройдёт CHECK в БД', () => {
    expect(() => createProductSchema.parse({ ...base, slug: 'плед' })).toThrow();
    expect(() => createProductSchema.parse({ ...base, slug: 'ab' })).toThrow();
  });

  it('требует ровно один вариант по умолчанию', () => {
    expect(() =>
      createProductSchema.parse({
        ...base,
        variants: [
          { title: 'A', priceMinor: 100000, isDefault: true },
          { title: 'B', priceMinor: 120000, isDefault: true },
        ],
      }),
    ).toThrow(/только один/);
  });

  it('отклоняет повтор названий вариантов', () => {
    expect(() =>
      createProductSchema.parse({
        ...base,
        variants: [
          { title: 'Серый', priceMinor: 100000 },
          { title: 'серый', priceMinor: 120000 },
        ],
      }),
    ).toThrow(/Повтор названия/);
  });

  it('проверяет imageUrls и лимит изображений', () => {
    expect(() => createProductSchema.parse({ ...base, imageUrls: ['not-a-url'] })).toThrow();
    expect(() => createProductSchema.parse({ ...base, imageUrls: ['/design/products/a.jpg'] })).toThrow();
    expect(() =>
      createProductSchema.parse({
        ...base,
        imageUrls: Array.from({ length: 11 }, (_, index) => `https://example.com/${index}.png`),
      }),
    ).toThrow();
  });

  it('принимает localhost в imageUrls: там демо-статика фронтенда', () => {
    const parsed = createProductSchema.parse({
      ...base,
      imageUrls: ['http://localhost:5173/design/products/keramika-1.jpg'],
    });

    expect(parsed.imageUrls).toEqual(['http://localhost:5173/design/products/keramika-1.jpg']);
  });
});

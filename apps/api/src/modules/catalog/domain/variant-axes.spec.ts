import { describe, expect, it } from 'vitest';
import { isDomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  assertUniqueVariantSkus,
  assertVariantAxes,
  assertVariantImages,
  axisSignature,
  normalizeVariantAxes,
  normalizeVariantSku,
  variantImageUrl,
} from './variant-axes.js';

function codeOf(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (error) {
    return isDomainError(error) ? error.code : 'UNKNOWN';
  }
}

describe('normalizeVariantAxes', () => {
  it('пустые оси → {}', () => {
    expect(normalizeVariantAxes(undefined)).toEqual({});
    expect(normalizeVariantAxes({})).toEqual({});
  });

  it('чистит пробелы в именах и значениях', () => {
    expect(normalizeVariantAxes({ ' Цвет ': ' Белый ' })).toEqual({ Цвет: 'Белый' });
  });

  it('больше трёх осей — 422 VALIDATION_ERROR', () => {
    expect(
      codeOf(() => normalizeVariantAxes({ a: '1', b: '2', c: '3', d: '4' })),
    ).toBe('VALIDATION_ERROR');
  });

  it('пустое имя или значение — 422 VALIDATION_ERROR', () => {
    expect(codeOf(() => normalizeVariantAxes({ ' ': 'Белый' }))).toBe('VALIDATION_ERROR');
    expect(codeOf(() => normalizeVariantAxes({ Цвет: ' ' }))).toBe('VALIDATION_ERROR');
  });

  it('слишком длинные имя и значение — 422 VALIDATION_ERROR', () => {
    expect(codeOf(() => normalizeVariantAxes({ ['я'.repeat(41)]: 'Белый' }))).toBe(
      'VALIDATION_ERROR',
    );
    expect(codeOf(() => normalizeVariantAxes({ Цвет: 'я'.repeat(61) }))).toBe('VALIDATION_ERROR');
  });
});

describe('normalizeVariantSku', () => {
  it('пустая строка и пробелы → null', () => {
    expect(normalizeVariantSku('')).toBeNull();
    expect(normalizeVariantSku('   ')).toBeNull();
    expect(normalizeVariantSku(null)).toBeNull();
    expect(normalizeVariantSku(undefined)).toBeNull();
  });

  it('тримит и ограничивает длину', () => {
    expect(normalizeVariantSku(' sku-1 ')).toBe('sku-1');
    expect(codeOf(() => normalizeVariantSku('x'.repeat(41)))).toBe('VALIDATION_ERROR');
  });
});

describe('assertVariantAxes', () => {
  it('варианты без осей — ок', () => {
    expect(
      codeOf(() =>
        assertVariantAxes([
          { title: 'Белый', axisValues: {} },
          { title: 'Серый', axisValues: {} },
        ]),
      ),
    ).toBeNull();
  });

  it('один набор осей и разные комбинации — ок', () => {
    expect(
      codeOf(() =>
        assertVariantAxes([
          { title: 'Белый S', axisValues: { Цвет: 'Белый', Размер: 'S' } },
          { title: 'Белый M', axisValues: { Цвет: 'Белый', Размер: 'M' } },
          { title: 'Чёрный S', axisValues: { Цвет: 'Чёрный', Размер: 'S' } },
        ]),
      ),
    ).toBeNull();
  });

  it('повтор комбинации (в т.ч. с другим порядком ключей) — 422 VARIANT_CONFLICT', () => {
    expect(
      codeOf(() =>
        assertVariantAxes([
          { title: 'Белый S', axisValues: { Цвет: 'Белый', Размер: 'S' } },
          { title: 'Белый S (2)', axisValues: { Размер: 'S', Цвет: 'Белый' } },
        ]),
      ),
    ).toBe('VARIANT_CONFLICT');
  });

  it('разный набор осей — 422 VARIANT_CONFLICT', () => {
    expect(
      codeOf(() =>
        assertVariantAxes([
          { title: 'Белый S', axisValues: { Цвет: 'Белый', Размер: 'S' } },
          { title: 'Белый', axisValues: { Цвет: 'Белый' } },
        ]),
      ),
    ).toBe('VARIANT_CONFLICT');
  });

  it('у одного варианта оси есть, у другого нет — 422 VARIANT_CONFLICT', () => {
    expect(
      codeOf(() =>
        assertVariantAxes([
          { title: 'Белый', axisValues: { Цвет: 'Белый' } },
          { title: 'Серый', axisValues: {} },
        ]),
      ),
    ).toBe('VARIANT_CONFLICT');
  });

  it('axisSignature не зависит от порядка ключей', () => {
    expect(axisSignature({ Цвет: 'Белый', Размер: 'S' })).toBe(
      axisSignature({ Размер: 'S', Цвет: 'Белый' }),
    );
  });
});

describe('assertUniqueVariantSkus', () => {
  it('null-ы не конфликтуют', () => {
    expect(
      codeOf(() =>
        assertUniqueVariantSkus([
          { title: 'Белый', sku: null },
          { title: 'Серый', sku: null },
        ]),
      ),
    ).toBeNull();
  });

  it('повтор SKU — 409 VARIANT_SKU_TAKEN', () => {
    expect(
      codeOf(() =>
        assertUniqueVariantSkus([
          { title: 'Белый', sku: 'SKU-1' },
          { title: 'Серый', sku: 'SKU-1' },
        ]),
      ),
    ).toBe('VARIANT_SKU_TAKEN');
  });
});

describe('assertVariantImages', () => {
  it('null и файл из галереи — ок', () => {
    expect(
      codeOf(() =>
        assertVariantImages(
          [
            { title: 'Белый', imageMediaId: null },
            { title: 'Серый', imageMediaId: 'm1' },
          ],
          ['m1', 'm2'],
        ),
      ),
    ).toBeNull();
  });

  it('фото не из галереи — 422 VARIANT_IMAGE_INVALID', () => {
    expect(
      codeOf(() =>
        assertVariantImages([{ title: 'Белый', imageMediaId: 'm9' }], ['m1', 'm2']),
      ),
    ).toBe('VARIANT_IMAGE_INVALID');
  });

  it('одно фото у двух вариантов — 422 VARIANT_CONFLICT', () => {
    expect(
      codeOf(() =>
        assertVariantImages(
          [
            { title: 'Белый', imageMediaId: 'm1' },
            { title: 'Серый', imageMediaId: 'm1' },
          ],
          ['m1'],
        ),
      ),
    ).toBe('VARIANT_CONFLICT');
  });
});

describe('variantImageUrl', () => {
  it('URL по индексу файла в галерее', () => {
    expect(variantImageUrl(['m1', 'm2'], ['u1', 'u2'], 'm2')).toBe('u2');
  });

  it('null и неизвестный файл → null', () => {
    expect(variantImageUrl(['m1'], ['u1'], null)).toBeNull();
    expect(variantImageUrl(['m1'], ['u1'], 'm9')).toBeNull();
  });
});

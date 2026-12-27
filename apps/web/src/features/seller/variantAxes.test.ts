import { describe, expect, it } from 'vitest';
import {
  buildVariantCombos,
  comboSignature,
  mergeVariantRows,
  parseAxisValues,
  toAxisDraftInputs,
  toAxisDrafts,
  validateVariantDrafts,
  type VariantMatrixRow,
} from './variantAxes';

function row(overrides: Partial<VariantMatrixRow> = {}): VariantMatrixRow {
  return {
    title: 'Белый, S',
    priceRub: '4500',
    stockQty: '2',
    unlimited: false,
    sku: 'SKU-1',
    axisValues: { Цвет: 'Белый', Размер: 'S' },
    imageMediaId: 'm1',
    ...overrides,
  };
}

describe('parseAxisValues', () => {
  it('разбирает строку через запятую без пустых и повторов', () => {
    expect(parseAxisValues(' Белый, Чёрный , Белый, ')).toEqual(['Белый', 'Чёрный']);
  });
});

describe('toAxisDrafts', () => {
  it('проверяет имя, значения и дубли осей', () => {
    expect(() => toAxisDrafts([{ name: ' ', values: 'Белый' }])).toThrow('У оси должно быть название');
    expect(() => toAxisDrafts([{ name: 'Цвет', values: ' ' }])).toThrow('нет значений');
    expect(() =>
      toAxisDrafts([
        { name: 'Цвет', values: 'Белый' },
        { name: 'цвет', values: 'Чёрный' },
      ]),
    ).toThrow('указана дважды');
  });
});

describe('buildVariantCombos', () => {
  it('две оси по два значения → четыре комбинации с подписями', () => {
    const combos = buildVariantCombos([
      { name: 'Цвет', values: ['Белый', 'Чёрный'] },
      { name: 'Размер', values: ['S', 'M'] },
    ]);
    expect(combos).toHaveLength(4);
    expect(combos[0]).toEqual({
      axisValues: { Цвет: 'Белый', Размер: 'S' },
      title: 'Белый, S',
    });
    expect(combos[3]?.title).toBe('Чёрный, M');
  });

  it('больше 20 комбинаций — ошибка', () => {
    expect(() =>
      buildVariantCombos([
        { name: 'A', values: ['1', '2', '3'] },
        { name: 'B', values: ['1', '2', '3'] },
        { name: 'C', values: ['1', '2', '3'] },
      ]),
    ).toThrow('Комбинаций больше 20');
  });

  it('пустой список осей → пустой список', () => {
    expect(buildVariantCombos([])).toEqual([]);
  });
});

describe('mergeVariantRows', () => {
  it('сохраняет цену, остаток, SKU и фото у совпавшей комбинации', () => {
    const combos = buildVariantCombos([
      { name: 'Цвет', values: ['Белый', 'Чёрный'] },
      { name: 'Размер', values: ['S'] },
    ]);
    const merged = mergeVariantRows([row()], combos, (combo) => ({
      title: combo.title,
      priceRub: '',
      stockQty: '',
      unlimited: true,
      sku: '',
      axisValues: { ...combo.axisValues },
      imageMediaId: '',
    }));

    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({
      title: 'Белый, S',
      priceRub: '4500',
      sku: 'SKU-1',
      imageMediaId: 'm1',
    });
    expect(merged[1]).toMatchObject({ title: 'Чёрный, S', priceRub: '', sku: '' });
  });

  it('исчезнувшие комбинации убираются', () => {
    const combos = buildVariantCombos([{ name: 'Цвет', values: ['Чёрный'] }]);
    const merged = mergeVariantRows([row()], combos, (combo) => ({
      title: combo.title,
      priceRub: '',
      stockQty: '',
      unlimited: true,
      sku: '',
      axisValues: { ...combo.axisValues },
      imageMediaId: '',
    }));
    expect(merged.map((item) => item.title)).toEqual(['Чёрный']);
  });
});

describe('validateVariantDrafts', () => {
  it('повтор SKU — ошибка', () => {
    expect(
      validateVariantDrafts([
        { title: 'Белый', sku: 'SKU-1', axisValues: {} },
        { title: 'Серый', sku: 'SKU-1', axisValues: {} },
      ]),
    ).toBe('SKU «SKU-1» указан дважды');
  });

  it('повтор комбинации — ошибка', () => {
    expect(
      validateVariantDrafts([
        { title: 'Белый S', sku: '', axisValues: { Цвет: 'Белый', Размер: 'S' } },
        { title: 'Белый S (2)', sku: '', axisValues: { Размер: 'S', Цвет: 'Белый' } },
      ]),
    ).toBe('Комбинация «Белый S (2)» повторяется');
  });

  it('разный набор осей — ошибка', () => {
    expect(
      validateVariantDrafts([
        { title: 'С осями', sku: '', axisValues: { Цвет: 'Белый' } },
        { title: 'Без осей', sku: '', axisValues: {} },
      ]),
    ).toBe('Оси должны быть у всех вариантов или ни у одного');
  });

  it('корректный набор — null', () => {
    expect(
      validateVariantDrafts([
        { title: 'Белый S', sku: 'SKU-1', axisValues: { Цвет: 'Белый', Размер: 'S' } },
        { title: 'Белый M', sku: 'SKU-2', axisValues: { Цвет: 'Белый', Размер: 'M' } },
      ]),
    ).toBeNull();
  });
});

describe('toAxisDraftInputs', () => {
  it('собирает оси из сохранённых вариантов', () => {
    expect(
      toAxisDraftInputs([
        { axisValues: { Цвет: 'Белый', Размер: 'S' } },
        { axisValues: { Цвет: 'Чёрный', Размер: 'M' } },
      ]),
    ).toEqual([
      { name: 'Цвет', values: 'Белый, Чёрный' },
      { name: 'Размер', values: 'S, M' },
    ]);
  });

  it('comboSignature не зависит от порядка ключей', () => {
    expect(comboSignature({ Цвет: 'Белый', Размер: 'S' })).toBe(
      comboSignature({ Размер: 'S', Цвет: 'Белый' }),
    );
  });
});

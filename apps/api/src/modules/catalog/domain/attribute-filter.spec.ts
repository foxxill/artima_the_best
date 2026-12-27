import { describe, expect, it } from 'vitest';
import {
  buildAttributeFilters,
  splitValues,
  type FilterableDefinition,
  type FilterableOption,
} from './attribute-filter.js';

function option(id: string, slug: string, isActive = true): FilterableOption {
  return { id, slug, isActive };
}

function definition(
  partial: Partial<FilterableDefinition> & Pick<FilterableDefinition, 'id' | 'code' | 'type'>,
): FilterableDefinition {
  return {
    isActive: true,
    isFilterable: true,
    options: [],
    ...partial,
  };
}

const material = definition({
  id: 'd-material',
  code: 'material',
  type: 'MULTISELECT',
  options: [option('o1', 'hlopok'), option('o2', 'len'), option('o3', 'sherst', false)],
});
const size = definition({
  id: 'd-size',
  code: 'razmer',
  type: 'SELECT',
  options: [option('o-m', 'm'), option('o-l', 'l')],
});
const year = definition({ id: 'd-year', code: 'god', type: 'NUMBER' });
const handmade = definition({ id: 'd-handmade', code: 'ruchnaya', type: 'BOOL' });
const care = definition({ id: 'd-care', code: 'uhod', type: 'TEXT', isFilterable: false });
const dimensions = definition({ id: 'd-dim', code: 'gabarit', type: 'DIMENSIONS' });
const inactive = definition({ id: 'd-old', code: 'staryj', type: 'TEXT', isActive: false });

const DEFINITIONS = [material, size, year, handmade, care, dimensions, inactive];

describe('splitValues', () => {
  it('разбивает запятые, схлопывает дубли и пустые значения', () => {
    expect(splitValues(['hlopok, len', 'hlopok', '  ', ''])).toEqual(['hlopok', 'len']);
  });
});

describe('buildAttributeFilters', () => {
  it('MULTISELECT: значения одного кода объединяются в один фильтр (OR в SQL)', () => {
    const filters = buildAttributeFilters({ material: ['hlopok, len'] }, DEFINITIONS);

    expect(filters).toEqual([
      { kind: 'OPTION', definitionId: 'd-material', code: 'material', optionIds: ['o1', 'o2'] },
    ]);
  });

  it('SELECT: несколько значений и повторяющиеся параметры поддерживаются', () => {
    const filters = buildAttributeFilters({ razmer: ['m', 'l', 'm'] }, DEFINITIONS);

    expect(filters).toEqual([
      { kind: 'OPTION', definitionId: 'd-size', code: 'razmer', optionIds: ['o-m', 'o-l'] },
    ]);
  });

  it('AND между кодами: каждый код — отдельный фильтр', () => {
    const filters = buildAttributeFilters({ material: ['hlopok'], razmer: ['m'] }, DEFINITIONS);

    expect(filters.map((filter) => filter.code).sort()).toEqual(['material', 'razmer']);
  });

  it('BOOL: только true/false одним значением', () => {
    expect(buildAttributeFilters({ ruchnaya: ['true'] }, DEFINITIONS)).toEqual([
      { kind: 'BOOL', definitionId: 'd-handmade', code: 'ruchnaya', value: true },
    ]);
    expect(() => buildAttributeFilters({ ruchnaya: ['да'] }, DEFINITIONS)).toThrowError(
      expect.objectContaining({
        code: 'VALIDATION_ERROR',
        httpStatus: 422,
        meta: { attributes: [{ code: 'ruchnaya', reason: 'VALUE_INVALID' }] },
      }),
    );
  });

  it('NUMBER: точное значение, диапазон и открытые границы', () => {
    expect(buildAttributeFilters({ god: ['2021'] }, DEFINITIONS)).toEqual([
      {
        kind: 'NUMBER',
        definitionId: 'd-year',
        code: 'god',
        ranges: [{ min: 2021, max: 2021 }],
      },
    ]);
    expect(buildAttributeFilters({ god: ['2020..2022,..1990,2000..'] }, DEFINITIONS)).toEqual([
      {
        kind: 'NUMBER',
        definitionId: 'd-year',
        code: 'god',
        ranges: [
          { min: 2020, max: 2022 },
          { min: null, max: 1990 },
          { min: 2000, max: null },
        ],
      },
    ]);
  });

  it('NUMBER: перевёрнутый, пустой и сверхбольшой диапазоны — 422', () => {
    for (const value of ['20..10', '..', 'abc', '1000000001']) {
      expect(() => buildAttributeFilters({ god: [value] }, DEFINITIONS)).toThrowError(
        expect.objectContaining({ code: 'VALIDATION_ERROR' }),
      );
    }
  });

  it('неизвестный slug значения — VALUE_INVALID', () => {
    expect(() => buildAttributeFilters({ material: ['shelk'] }, DEFINITIONS)).toThrowError(
      expect.objectContaining({
        code: 'VALIDATION_ERROR',
        meta: { attributes: [{ code: 'material', reason: 'VALUE_INVALID' }] },
      }),
    );
  });

  it('неактивная опция не находится, неактивное определение — UNKNOWN', () => {
    expect(() => buildAttributeFilters({ material: ['sherst'] }, DEFINITIONS)).toThrowError(
      expect.objectContaining({ code: 'VALIDATION_ERROR' }),
    );
    expect(() => buildAttributeFilters({ staryj: ['x'] }, DEFINITIONS)).toThrowError(
      expect.objectContaining({
        meta: { attributes: [{ code: 'staryj', reason: 'UNKNOWN' }] },
      }),
    );
  });

  it('нефильтруемое определение и неподдерживаемый тип — 422', () => {
    expect(() => buildAttributeFilters({ uhod: ['ручная'] }, DEFINITIONS)).toThrowError(
      expect.objectContaining({
        meta: { attributes: [{ code: 'uhod', reason: 'NOT_FILTERABLE' }] },
      }),
    );
    expect(() => buildAttributeFilters({ gabarit: ['30..40'] }, DEFINITIONS)).toThrowError(
      expect.objectContaining({
        meta: { attributes: [{ code: 'gabarit', reason: 'UNSUPPORTED_TYPE' }] },
      }),
    );
  });

  it('пустой фильтр, слишком много значений и кодов — 422', () => {
    expect(() => buildAttributeFilters({ material: [''] }, DEFINITIONS)).toThrowError(
      expect.objectContaining({
        meta: { attributes: [{ code: 'material', reason: 'EMPTY' }] },
      }),
    );

    const tooManyValues = Array.from({ length: 21 }, (_, index) => `v${index}`);
    expect(() => buildAttributeFilters({ razmer: tooManyValues }, DEFINITIONS)).toThrowError(
      expect.objectContaining({
        meta: { attributes: [{ code: 'razmer', reason: 'TOO_MANY_VALUES' }] },
      }),
    );

    const tooManyCodes = Object.fromEntries(
      Array.from({ length: 11 }, (_, index) => [`code${index}`, ['x']]),
    );
    expect(() => buildAttributeFilters(tooManyCodes, DEFINITIONS)).toThrowError(
      expect.objectContaining({
        meta: { attributes: [{ code: '*', reason: 'TOO_MANY_FILTERS' }] },
      }),
    );
  });

  it('ошибки по нескольким кодам сортируются по коду', () => {
    try {
      buildAttributeFilters({ razmer: ['x'], material: ['y'] }, DEFINITIONS);
      expect.unreachable('должна быть ошибка');
    } catch (error) {
      expect(error).toMatchObject({
        code: 'VALIDATION_ERROR',
        meta: {
          attributes: [
            { code: 'material', reason: 'VALUE_INVALID' },
            { code: 'razmer', reason: 'VALUE_INVALID' },
          ],
        },
      });
    }
  });
});

import { describe, expect, it } from 'vitest';
import type { AttributeValueType, PublicTaxonomyDefinition } from '../../api/types';
import {
  attributeNamesForCodes,
  emptyAttributeDraft,
  missingAttributeCodes,
  missingRequiredAttributeNames,
  toAttributeDrafts,
  toAttributesPayload,
} from './draft';

function definition(
  code: string,
  type: AttributeValueType,
  overrides: Partial<PublicTaxonomyDefinition> = {},
): PublicTaxonomyDefinition {
  return {
    id: `d-${code}`,
    categoryId: 'cat-1',
    code,
    name: code,
    help: null,
    type,
    unit: null,
    isRequired: false,
    isFilterable: false,
    includeDescendants: true,
    position: 0,
    options: [],
    ...overrides,
  };
}

const definitions = [
  definition('material', 'MULTISELECT', { name: 'Материал' }),
  definition('razmer', 'SELECT', { name: 'Размер' }),
  definition('ves', 'NUMBER', { name: 'Вес', unit: 'кг' }),
  definition('uhod', 'TEXT', { name: 'Уход' }),
  definition('ruchnaya', 'BOOL', { name: 'Ручная работа' }),
  definition('gabarity', 'DIMENSIONS', { name: 'Габариты', unit: 'см' }),
];

describe('toAttributeDrafts', () => {
  it('переводит значения API в строки формы', () => {
    const drafts = toAttributeDrafts(definitions, {
      material: ['hlopok', 'len'],
      razmer: 'm',
      ves: 1.5,
      uhod: 'Ручная стирка',
      ruchnaya: false,
      gabarity: { length: 30, width: 20, height: 10 },
    });

    expect(drafts).toEqual({
      material: { options: ['hlopok', 'len'] },
      razmer: { option: 'm' },
      ves: { number: '1.5' },
      uhod: { text: 'Ручная стирка' },
      ruchnaya: { bool: false },
      gabarity: { length: '30', width: '20', height: '10' },
    });
  });

  it('без значений отдаёт пустые заготовки по типу', () => {
    expect(toAttributeDrafts(definitions)).toEqual({
      material: { options: [] },
      razmer: { option: '' },
      ves: { number: '' },
      uhod: { text: '' },
      ruchnaya: { bool: undefined },
      gabarity: { length: '', width: '', height: '' },
    });
  });

  it('несовместимое значение своего типа не ломает форму', () => {
    const drafts = toAttributeDrafts([definition('razmer', 'SELECT')], {
      razmer: ['m'],
    });

    expect(drafts.razmer).toEqual({ option: '' });
  });
});

describe('toAttributesPayload', () => {
  it('отправляет только заполненные значения, `false` — тоже значение', () => {
    const payload = toAttributesPayload(definitions, {
      material: { options: ['hlopok'] },
      razmer: { option: '' },
      ves: { number: '1,5' },
      uhod: { text: '   ' },
      ruchnaya: { bool: false },
      gabarity: { length: '30', width: '', height: '10' },
    });

    expect(payload).toEqual({
      material: ['hlopok'],
      ves: 1.5,
      ruchnaya: false,
    });
  });

  it('пустая форма — пустой объект, а не набор пустых ключей', () => {
    const payload = toAttributesPayload(
      definitions,
      Object.fromEntries(
        definitions.map((item) => [item.code, emptyAttributeDraft(item.type)]),
      ),
    );

    expect(payload).toEqual({});
  });

  it('незаполненный BOOL не отправляется, а «нет» отправляется', () => {
    expect(toAttributesPayload([definition('ruchnaya', 'BOOL')], { ruchnaya: {} })).toEqual({});
    expect(
      toAttributesPayload([definition('ruchnaya', 'BOOL')], { ruchnaya: { bool: false } }),
    ).toEqual({ ruchnaya: false });
  });
});

describe('подсказки и ошибки публикации', () => {
  it('перечисляет названия незаполненных обязательных характеристик', () => {
    const required = [
      definition('material', 'MULTISELECT', { name: 'Материал', isRequired: true }),
      definition('razmer', 'SELECT', { name: 'Размер', isRequired: true }),
      definition('uhod', 'TEXT', { name: 'Уход' }),
    ];

    expect(missingRequiredAttributeNames(required, { material: ['hlopok'] })).toEqual(['Размер']);
  });

  it('коды из details.missing превращает в названия, незнакомые оставляет кодом', () => {
    expect(attributeNamesForCodes(definitions, ['material', 'cvet'])).toEqual([
      'Материал',
      'cvet',
    ]);
  });

  it('missingAttributeCodes достаёт коды из details и терпит мусор', () => {
    expect(missingAttributeCodes({ missing: ['material', 42, 'god'] })).toEqual([
      'material',
      'god',
    ]);
    expect(missingAttributeCodes(undefined)).toEqual([]);
    expect(missingAttributeCodes({ missing: 'material' })).toEqual([]);
  });
});

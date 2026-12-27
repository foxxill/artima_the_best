import { describe, expect, it } from 'vitest';
import {
  assertAttributeDefinitionShape,
  describeProductAttributes,
  findMissingRequiredAttributes,
  normalizeProductAttributes,
  presentAttributes,
  selectApplicableDefinitions,
  type AttributeDefinitionForPresentation,
  type AttributeOptionRef,
  type JoinedAttributeRow,
  type ScopedAttributeDefinition,
} from './product-attributes.js';

function option(id: string, slug: string, isActive = true): AttributeOptionRef {
  return { id, slug, value: slug, isActive };
}

const OPTIONS = [option('o1', 'hlopok'), option('o2', 'len'), option('o3', 'sherst', false)];

function definition(
  partial: Partial<ScopedAttributeDefinition> &
    Pick<ScopedAttributeDefinition, 'id' | 'code' | 'type'>,
): ScopedAttributeDefinition {
  return {
    categoryId: 'cat-root',
    categoryPath: '/odezhda/',
    includeDescendants: true,
    unit: null,
    isRequired: false,
    isActive: true,
    options: OPTIONS,
    ...partial,
  };
}

const material = definition({ id: 'd-material', code: 'material', type: 'MULTISELECT' });
const size = definition({
  id: 'd-size',
  code: 'razmer',
  type: 'SELECT',
  options: [option('o-m', 'm')],
});
const weight = definition({
  id: 'd-weight',
  code: 'ves',
  type: 'NUMBER',
  unit: 'кг',
  categoryPath: '/dom/',
  categoryId: 'cat-dom',
  options: [],
});
const care = definition({
  id: 'd-care',
  code: 'uhod',
  type: 'TEXT',
  categoryPath: '/dom/',
  categoryId: 'cat-dom',
  options: [],
});
const signed = definition({
  id: 'd-signed',
  code: 'podpis',
  type: 'BOOL',
  categoryPath: '/dom/',
  categoryId: 'cat-dom',
  options: [],
});
const dimensions = definition({
  id: 'd-dims',
  code: 'gabarity',
  type: 'DIMENSIONS',
  unit: 'см',
  categoryPath: '/dom/',
  categoryId: 'cat-dom',
  options: [],
});

describe('normalizeProductAttributes', () => {
  it('SELECT: slug превращается в optionId', () => {
    const rows = normalizeProductAttributes([size], { razmer: 'm' });
    expect(rows).toEqual([
      {
        definitionId: 'd-size',
        optionId: 'o-m',
        valueText: null,
        valueNumber: null,
        valueBool: null,
        valueLength: null,
        valueWidth: null,
        valueHeight: null,
      },
    ]);
  });

  it('MULTISELECT: массив slug’ов, дубли схлопываются, пустой массив очищает', () => {
    expect(
      normalizeProductAttributes([material], { material: ['hlopok', 'len', 'hlopok'] }),
    ).toEqual([
      expect.objectContaining({ definitionId: 'd-material', optionId: 'o1' }),
      expect.objectContaining({ definitionId: 'd-material', optionId: 'o2' }),
    ]);
    expect(normalizeProductAttributes([material], { material: [] })).toEqual([]);
  });

  it('MULTISELECT: не массив — ATTRIBUTE_VALUE_INVALID', () => {
    expect(() => normalizeProductAttributes([material], { material: 'hlopok' })).toThrowError(
      expect.objectContaining({ code: 'ATTRIBUTE_VALUE_INVALID', httpStatus: 422 }),
    );
  });

  it('неизвестный или неактивный slug опции — ATTRIBUTE_VALUE_INVALID', () => {
    expect(() => normalizeProductAttributes([material], { material: ['shelk'] })).toThrowError(
      expect.objectContaining({ code: 'ATTRIBUTE_VALUE_INVALID' }),
    );
    expect(() => normalizeProductAttributes([material], { material: ['sherst'] })).toThrowError(
      expect.objectContaining({ code: 'ATTRIBUTE_VALUE_INVALID' }),
    );
  });

  it('NUMBER: конечное число в пределах, иначе ошибка', () => {
    expect(normalizeProductAttributes([weight], { ves: 1.25 })).toEqual([
      expect.objectContaining({ definitionId: 'd-weight', valueNumber: 1.25 }),
    ]);
    for (const bad of ['1', Number.NaN, Number.POSITIVE_INFINITY, 2_000_000_000]) {
      expect(() => normalizeProductAttributes([weight], { ves: bad })).toThrowError(
        expect.objectContaining({ code: 'ATTRIBUTE_VALUE_INVALID' }),
      );
    }
  });

  it('TEXT: обрезает пробелы, пустой и слишком длинный текст запрещены', () => {
    expect(normalizeProductAttributes([care], { uhod: '  Ручная стирка  ' })).toEqual([
      expect.objectContaining({ definitionId: 'd-care', valueText: 'Ручная стирка' }),
    ]);
    expect(() => normalizeProductAttributes([care], { uhod: '   ' })).toThrowError(
      expect.objectContaining({ code: 'ATTRIBUTE_VALUE_INVALID' }),
    );
    expect(() => normalizeProductAttributes([care], { uhod: 'я'.repeat(2001) })).toThrowError(
      expect.objectContaining({ code: 'ATTRIBUTE_VALUE_INVALID' }),
    );
    expect(() => normalizeProductAttributes([care], { uhod: 42 })).toThrowError(
      expect.objectContaining({ code: 'ATTRIBUTE_VALUE_INVALID' }),
    );
  });

  it('BOOL: только boolean', () => {
    expect(normalizeProductAttributes([signed], { podpis: true })).toEqual([
      expect.objectContaining({ definitionId: 'd-signed', valueBool: true }),
    ]);
    expect(() => normalizeProductAttributes([signed], { podpis: 'true' })).toThrowError(
      expect.objectContaining({ code: 'ATTRIBUTE_VALUE_INVALID' }),
    );
  });

  it('DIMENSIONS: три положительных числа, лишние и неполные наборы запрещены', () => {
    expect(
      normalizeProductAttributes([dimensions], { gabarity: { length: 30, width: 20, height: 10 } }),
    ).toEqual([
      expect.objectContaining({
        definitionId: 'd-dims',
        valueLength: 30,
        valueWidth: 20,
        valueHeight: 10,
      }),
    ]);
    for (const bad of [
      { length: 30, width: 20 },
      { length: 30, width: 20, height: 0 },
      { length: -1, width: 20, height: 10 },
      { length: 30, width: 20, height: 10, depth: 5 },
      '30x20x10',
    ]) {
      expect(() => normalizeProductAttributes([dimensions], { gabarity: bad })).toThrowError(
        expect.objectContaining({ code: 'ATTRIBUTE_VALUE_INVALID' }),
      );
    }
  });

  it('null очищает значение и не создаёт строк', () => {
    expect(normalizeProductAttributes([material, weight], { material: null, ves: null })).toEqual(
      [],
    );
  });

  it('неизвестный код — ATTRIBUTE_DEFINITION_NOT_FOUND с кодом в details', () => {
    expect(() => normalizeProductAttributes([material], { cvet: 'belyj' })).toThrowError(
      expect.objectContaining({
        code: 'ATTRIBUTE_DEFINITION_NOT_FOUND',
        meta: { code: 'cvet' },
      }),
    );
  });
});

describe('selectApplicableDefinitions', () => {
  const root = { id: 'cat-root', path: '/odezhda/' };
  const child = { id: 'cat-child', path: '/odezhda/futbolki/' };
  const dom = { id: 'cat-dom', path: '/dom/' };

  const rootMaterial = definition({ id: 'd-root-material', code: 'material', type: 'MULTISELECT' });
  const childMaterial = definition({
    id: 'd-child-material',
    code: 'material',
    type: 'SELECT',
    categoryId: 'cat-child',
    categoryPath: '/odezhda/futbolki/',
  });
  const rootSize = definition({
    id: 'd-root-size',
    code: 'razmer',
    type: 'SELECT',
    includeDescendants: false,
  });
  const inactive = definition({
    id: 'd-inactive',
    code: 'arhiv',
    type: 'TEXT',
    isActive: false,
  });
  const domWeight = weight;

  it('лист получает определения корня и перекрывает код ближайшим', () => {
    const applicable = selectApplicableDefinitions(
      [rootMaterial, childMaterial, rootSize, inactive, domWeight],
      child,
    );

    expect(applicable.map((item) => `${item.code}:${item.id}`)).toEqual([
      'material:d-child-material',
    ]);
  });

  it('своя категория видит свои определения, включая includeDescendants=false', () => {
    const applicable = selectApplicableDefinitions(
      [rootMaterial, childMaterial, rootSize, inactive, domWeight],
      root,
    );

    expect(applicable.map((item) => `${item.code}:${item.id}`)).toEqual([
      'material:d-root-material',
      'razmer:d-root-size',
    ]);
  });

  it('чужая ветка определений не получает', () => {
    const applicable = selectApplicableDefinitions(
      [rootMaterial, childMaterial, rootSize, domWeight],
      dom,
    );

    expect(applicable.map((item) => item.code)).toEqual(['ves']);
  });
});

describe('findMissingRequiredAttributes', () => {
  const requiredMaterial = { ...material, isRequired: true };
  const requiredSize = { ...size, isRequired: true };

  it('возвращает коды незаполненных обязательных определений', () => {
    expect(findMissingRequiredAttributes([requiredMaterial, requiredSize, weight], [])).toEqual([
      'material',
      'razmer',
    ]);
  });

  it('необязательные определения не требуются, одна строка закрывает MULTISELECT', () => {
    const rows = normalizeProductAttributes([requiredMaterial], { material: ['hlopok'] });
    expect(findMissingRequiredAttributes([requiredMaterial, weight], rows)).toEqual([]);
  });
});

describe('assertAttributeDefinitionShape', () => {
  it('числовым типам нужна единица измерения', () => {
    expect(() => assertAttributeDefinitionShape({ type: 'NUMBER', unit: null, optionsCount: 0 }))
      .toThrowError(expect.objectContaining({ code: 'ATTRIBUTE_DEFINITION_INVALID' }));
    expect(() =>
      assertAttributeDefinitionShape({ type: 'DIMENSIONS', unit: 'см', optionsCount: 0 }),
    ).not.toThrow();
  });

  it('единица измерения запрещена для нечисловых типов', () => {
    expect(() => assertAttributeDefinitionShape({ type: 'TEXT', unit: 'кг', optionsCount: 0 }))
      .toThrowError(expect.objectContaining({ code: 'ATTRIBUTE_DEFINITION_INVALID' }));
  });

  it('справочник допустим только у SELECT и MULTISELECT', () => {
    expect(() => assertAttributeDefinitionShape({ type: 'BOOL', unit: null, optionsCount: 1 }))
      .toThrowError(expect.objectContaining({ code: 'ATTRIBUTE_DEFINITION_INVALID' }));
    expect(() =>
      assertAttributeDefinitionShape({ type: 'SELECT', unit: null, optionsCount: 2 }),
    ).not.toThrow();
  });
});

describe('presentAttributes', () => {
  function row(
    partial: Partial<JoinedAttributeRow> & Pick<JoinedAttributeRow, 'code' | 'type'>,
  ): JoinedAttributeRow {
    return {
      definitionId: `d-${partial.code}`,
      optionId: null,
      optionSlug: null,
      valueText: null,
      valueNumber: null,
      valueBool: null,
      valueLength: null,
      valueWidth: null,
      valueHeight: null,
      ...partial,
    };
  }

  it('собирает значения всех типов в форму API', () => {
    const attributes = presentAttributes([
      row({ code: 'razmer', type: 'SELECT', optionId: 'o1', optionSlug: 'm' }),
      row({ code: 'material', type: 'MULTISELECT', optionId: 'o1', optionSlug: 'hlopok' }),
      row({ code: 'material', type: 'MULTISELECT', optionId: 'o2', optionSlug: 'len' }),
      row({ code: 'ves', type: 'NUMBER', valueNumber: 1.2 }),
      row({ code: 'uhod', type: 'TEXT', valueText: 'Ручная стирка' }),
      row({ code: 'podpis', type: 'BOOL', valueBool: false }),
      row({
        code: 'gabarity',
        type: 'DIMENSIONS',
        valueLength: 30,
        valueWidth: 20,
        valueHeight: 10,
      }),
    ]);

    expect(attributes).toEqual({
      razmer: 'm',
      material: ['hlopok', 'len'],
      ves: 1.2,
      uhod: 'Ручная стирка',
      podpis: false,
      gabarity: { length: 30, width: 20, height: 10 },
    });
  });

  it('без значений — пустой объект', () => {
    expect(presentAttributes([])).toEqual({});
  });
});

describe('describeProductAttributes', () => {
  function option(id: string, slug: string, value: string): AttributeOptionRef {
    return { id, slug, value, isActive: true };
  }

  function definition(
    partial: Pick<AttributeDefinitionForPresentation, 'code' | 'name' | 'type'> &
      Partial<AttributeDefinitionForPresentation>,
  ): AttributeDefinitionForPresentation {
    return { unit: null, options: [], ...partial };
  }

  function row(
    partial: Partial<JoinedAttributeRow> & Pick<JoinedAttributeRow, 'code' | 'type'>,
  ): JoinedAttributeRow {
    return {
      definitionId: `d-${partial.code}`,
      optionId: null,
      optionSlug: null,
      valueText: null,
      valueNumber: null,
      valueBool: null,
      valueLength: null,
      valueWidth: null,
      valueHeight: null,
      ...partial,
    };
  }

  const definitions = [
    definition({
      code: 'material',
      name: 'Материал',
      type: 'MULTISELECT',
      options: [option('o1', 'hlopok', 'Хлопок'), option('o2', 'len', 'Лён')],
    }),
    definition({
      code: 'razmer',
      name: 'Размер',
      type: 'SELECT',
      options: [option('o3', 'm', 'M')],
    }),
    definition({ code: 'god', name: 'Год', type: 'NUMBER', unit: 'год' }),
    definition({ code: 'uhod', name: 'Уход', type: 'TEXT' }),
    definition({ code: 'ruchnaya', name: 'Ручная работа', type: 'BOOL' }),
    definition({ code: 'gabarity', name: 'Габариты', type: 'DIMENSIONS', unit: 'см' }),
  ];

  it('отдаёт подписи, человекочитаемые опции, числа, флаги и габариты', () => {
    const attributes = describeProductAttributes(definitions, [
      row({ code: 'material', type: 'MULTISELECT', optionId: 'o1', optionSlug: 'hlopok' }),
      row({ code: 'material', type: 'MULTISELECT', optionId: 'o2', optionSlug: 'len' }),
      row({ code: 'razmer', type: 'SELECT', optionId: 'o3', optionSlug: 'm' }),
      row({ code: 'god', type: 'NUMBER', valueNumber: 2021 }),
      row({ code: 'uhod', type: 'TEXT', valueText: 'Ручная стирка' }),
      row({ code: 'ruchnaya', type: 'BOOL', valueBool: false }),
      row({
        code: 'gabarity',
        type: 'DIMENSIONS',
        valueLength: 30,
        valueWidth: 20,
        valueHeight: 10,
      }),
    ]);

    expect(attributes).toEqual([
      { code: 'material', name: 'Материал', type: 'MULTISELECT', unit: null, value: ['Хлопок', 'Лён'] },
      { code: 'razmer', name: 'Размер', type: 'SELECT', unit: null, value: 'M' },
      { code: 'god', name: 'Год', type: 'NUMBER', unit: 'год', value: 2021 },
      { code: 'uhod', name: 'Уход', type: 'TEXT', unit: null, value: 'Ручная стирка' },
      { code: 'ruchnaya', name: 'Ручная работа', type: 'BOOL', unit: null, value: false },
      {
        code: 'gabarity',
        name: 'Габариты',
        type: 'DIMENSIONS',
        unit: 'см',
        value: { length: 30, width: 20, height: 10 },
      },
    ]);
  });

  it('порядок задаёт репозиторий, чужие и неполные строки пропускаются', () => {
    const attributes = describeProductAttributes(
      [definition({ code: 'god', name: 'Год', type: 'NUMBER', unit: 'год' })],
      [
        row({ code: 'god', type: 'NUMBER', valueNumber: 2020 }),
        row({ code: 'material', type: 'SELECT', optionSlug: 'hlopok' }),
        row({ code: 'gabarity', type: 'DIMENSIONS', valueLength: 10, valueWidth: 5 }),
      ],
    );

    expect(attributes).toEqual([
      { code: 'god', name: 'Год', type: 'NUMBER', unit: 'год', value: 2020 },
    ]);
  });

  it('опцию, убранную из словаря, отдаёт сохранённым slug’ом', () => {
    const attributes = describeProductAttributes(
      [definition({ code: 'razmer', name: 'Размер', type: 'SELECT', options: [] })],
      [row({ code: 'razmer', type: 'SELECT', optionSlug: 'xl' })],
    );

    expect(attributes).toEqual([
      { code: 'razmer', name: 'Размер', type: 'SELECT', unit: null, value: 'xl' },
    ]);
  });

  it('без значений — пустой массив', () => {
    expect(describeProductAttributes(definitions, [])).toEqual([]);
  });
});

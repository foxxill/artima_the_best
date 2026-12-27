import { DomainError } from '../../../shared/kernel/errors/domain-error.js';

/** Типы значений характеристик (ADR-0006); совпадают с enum `catalog.AttributeType`. */
export type AttributeValueType =
  | 'SELECT'
  | 'MULTISELECT'
  | 'NUMBER'
  | 'TEXT'
  | 'BOOL'
  | 'DIMENSIONS';

export interface AttributeOptionRef {
  readonly id: string;
  readonly slug: string;
  readonly value: string;
  readonly isActive: boolean;
}

export interface AttributeDefinitionRef {
  readonly id: string;
  readonly code: string;
  readonly type: AttributeValueType;
  readonly unit: string | null;
  readonly isRequired: boolean;
  readonly isActive: boolean;
}

/** Определение вместе с категорией-владельцем: по её пути решается наследование. */
export interface ScopedAttributeDefinition extends AttributeDefinitionRef {
  readonly categoryId: string;
  readonly categoryPath: string;
  readonly includeDescendants: boolean;
  readonly options: readonly AttributeOptionRef[];
}

export interface DimensionsValue {
  readonly length: number;
  readonly width: number;
  readonly height: number;
}

/** Значение характеристики в форме API: одна форма на тип определения. */
export type AttributeValue = string | readonly string[] | number | boolean | DimensionsValue;

/** Атрибуты товара в форме API: код определения → значение. */
export type ProductAttributes = Readonly<Record<string, AttributeValue>>;

/** Строка `catalog."ProductAttribute"`: ровно одна форма значения (CHECK в БД). */
export interface ProductAttributeRow {
  readonly definitionId: string;
  readonly optionId: string | null;
  readonly valueText: string | null;
  readonly valueNumber: number | null;
  readonly valueBool: boolean | null;
  readonly valueLength: number | null;
  readonly valueWidth: number | null;
  readonly valueHeight: number | null;
}

/** Строка значения вместе с кодом/типом определения и slug'ом опции — для ответов API. */
export interface JoinedAttributeRow extends ProductAttributeRow {
  readonly code: string;
  readonly type: AttributeValueType;
  readonly optionSlug: string | null;
}

export const MAX_ATTRIBUTE_TEXT_LENGTH = 2000;
export const MAX_ATTRIBUTE_NUMBER = 1_000_000_000;
/** Формат кода совпадает с CHECK `AttributeDefinition_code_format_chk`. */
export const ATTRIBUTE_CODE_PATTERN = /^[a-z][a-z0-9_-]{1,40}$/;
/** Формат slug опции совпадает с CHECK `AttributeOption_slug_format_chk`. */
export const ATTRIBUTE_OPTION_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,59}$/;

export interface CategoryPlacement {
  readonly id: string;
  readonly path: string;
}

/**
 * Определения, применимые к категории товара: собственные и унаследованные
 * (`includeDescendants`). Ближайшее к товару определение перекрывает предка с тем же кодом.
 */
export function selectApplicableDefinitions(
  definitions: readonly ScopedAttributeDefinition[],
  category: CategoryPlacement,
): ScopedAttributeDefinition[] {
  const ordered = definitions
    .filter((definition) => definition.isActive)
    .sort((left, right) => left.categoryPath.length - right.categoryPath.length);

  const applicable = new Map<string, ScopedAttributeDefinition>();
  for (const definition of ordered) {
    const own = definition.categoryId === category.id;
    const inherited =
      definition.includeDescendants &&
      category.path !== definition.categoryPath &&
      category.path.startsWith(definition.categoryPath);
    if (own || inherited) {
      applicable.set(definition.code, definition);
    }
  }
  return [...applicable.values()].sort((left, right) => left.code.localeCompare(right.code));
}

/**
 * Проверяет значения по определениям и переводит их в строки `ProductAttribute`.
 * `null` очищает значение (строки не создаются), `[]` у `MULTISELECT` — тоже.
 * Неизвестный код — `ATTRIBUTE_DEFINITION_NOT_FOUND` (422), неверная форма — `ATTRIBUTE_VALUE_INVALID`.
 */
export function normalizeProductAttributes(
  definitions: readonly ScopedAttributeDefinition[],
  input: Readonly<Record<string, unknown>>,
): ProductAttributeRow[] {
  const byCode = new Map(definitions.map((definition) => [definition.code, definition]));
  const rows: ProductAttributeRow[] = [];

  for (const [code, raw] of Object.entries(input)) {
    const definition = byCode.get(code);
    if (!definition) {
      throw DomainError.validation(
        'ATTRIBUTE_DEFINITION_NOT_FOUND',
        `Характеристика «${code}» не определена для категории товара`,
        { code },
      );
    }
    if (raw === null || raw === undefined) {
      continue;
    }
    rows.push(...normalizeValue(definition, raw));
  }

  return rows;
}

/** Коды обязательных определений, для которых у товара нет значения: для проверки публикации. */
export function findMissingRequiredAttributes(
  definitions: readonly ScopedAttributeDefinition[],
  rows: readonly ProductAttributeRow[],
): string[] {
  const filled = new Set(rows.map((row) => row.definitionId));
  return definitions
    .filter((definition) => definition.isRequired && !filled.has(definition.id))
    .map((definition) => definition.code)
    .sort();
}

/** Проверка формы самого определения: единица измерения и наличие справочника. */
export function assertAttributeDefinitionShape(input: {
  readonly type: AttributeValueType;
  readonly unit: string | null;
  readonly optionsCount: number;
  readonly code?: string;
}): void {
  const needsUnit = input.type === 'NUMBER' || input.type === 'DIMENSIONS';
  const codes = input.code === undefined ? {} : { code: input.code };

  if (needsUnit && (input.unit === null || input.unit.trim().length === 0)) {
    throw DomainError.validation(
      'ATTRIBUTE_DEFINITION_INVALID',
      'Для числовой характеристики нужна единица измерения',
      codes,
    );
  }
  if (!needsUnit && input.unit !== null) {
    throw DomainError.validation(
      'ATTRIBUTE_DEFINITION_INVALID',
      'Единица измерения допустима только у числовых характеристик',
      codes,
    );
  }
  const hasOptions = input.type === 'SELECT' || input.type === 'MULTISELECT';
  if (!hasOptions && input.optionsCount > 0) {
    throw DomainError.validation(
      'ATTRIBUTE_DEFINITION_INVALID',
      'Справочник значений допустим только у SELECT и MULTISELECT',
      codes,
    );
  }
}

/**
 * Строки значений → форма API. Значения неактивных определений в ответ не попадают:
 * репозиторий уже отфильтровал их по `isActive`.
 */
export function presentAttributes(rows: readonly JoinedAttributeRow[]): ProductAttributes {
  const grouped = new Map<string, JoinedAttributeRow[]>();
  for (const row of rows) {
    const list = grouped.get(row.code);
    if (list) {
      list.push(row);
    } else {
      grouped.set(row.code, [row]);
    }
  }

  const result: Record<string, AttributeValue> = {};
  for (const [code, list] of grouped) {
    const first = list[0];
    if (!first) {
      continue;
    }
    switch (first.type) {
      case 'SELECT':
        if (first.optionSlug !== null) {
          result[code] = first.optionSlug;
        }
        break;
      case 'MULTISELECT':
        result[code] = list.flatMap((row) => (row.optionSlug === null ? [] : [row.optionSlug]));
        break;
      case 'NUMBER':
        if (first.valueNumber !== null) {
          result[code] = first.valueNumber;
        }
        break;
      case 'TEXT':
        if (first.valueText !== null) {
          result[code] = first.valueText;
        }
        break;
      case 'BOOL':
        if (first.valueBool !== null) {
          result[code] = first.valueBool;
        }
        break;
      case 'DIMENSIONS':
        if (
          first.valueLength !== null &&
          first.valueWidth !== null &&
          first.valueHeight !== null
        ) {
          result[code] = {
            length: first.valueLength,
            width: first.valueWidth,
            height: first.valueHeight,
          };
        }
        break;
      default:
        break;
    }
  }
  return result;
}

/**
 * Определение в том виде, который нужен для описания значений в карточке товара:
 * подпись и справочник значений (`slug` → `value`). Структурный тип, а не
 * `TaxonomyDefinitionRecord`, чтобы домен не зависел от репозитория.
 */
export interface AttributeDefinitionForPresentation {
  readonly code: string;
  readonly name: string;
  readonly type: AttributeValueType;
  readonly unit: string | null;
  readonly options: readonly AttributeOptionRef[];
}

/** Характеристика карточки витрины (`PDP-09`): подпись, тип, единица и значение. */
export interface DescribedAttribute {
  readonly code: string;
  readonly name: string;
  readonly type: AttributeValueType;
  readonly unit: string | null;
  readonly value: AttributeValue;
}

/**
 * Строки значений → характеристики карточки витрины с человекочитаемыми значениями
 * (этап 1.4, `PDP-09`). Порядок задаёт репозиторий (`position`, `code`), поэтому
 * значение отдаётся как пришло. Неактивная опция остаётся видимой: значение сохранено
 * в товаре, словарь лишь не предлагает её для новых товаров.
 */
export function describeProductAttributes(
  definitions: readonly AttributeDefinitionForPresentation[],
  rows: readonly JoinedAttributeRow[],
): DescribedAttribute[] {
  const byCode = new Map(definitions.map((definition) => [definition.code, definition]));
  const grouped = new Map<string, JoinedAttributeRow[]>();
  for (const row of rows) {
    const list = grouped.get(row.code);
    if (list) {
      list.push(row);
    } else {
      grouped.set(row.code, [row]);
    }
  }

  const described: DescribedAttribute[] = [];
  for (const [code, list] of grouped) {
    const definition = byCode.get(code);
    if (!definition) {
      continue;
    }
    const value = describeValue(definition, list);
    if (value === null) {
      continue;
    }
    described.push({
      code,
      name: definition.name,
      type: definition.type,
      unit: definition.unit,
      value,
    });
  }
  return described;
}

function describeValue(
  definition: AttributeDefinitionForPresentation,
  rows: readonly JoinedAttributeRow[],
): AttributeValue | null {
  const first = rows[0];
  if (!first) {
    return null;
  }

  switch (definition.type) {
    case 'SELECT': {
      const slug = first.optionSlug;
      if (slug === null) {
        return null;
      }
      return optionValue(definition, slug) ?? slug;
    }
    case 'MULTISELECT': {
      const values = rows.flatMap((row) => {
        const value = row.optionSlug === null ? null : optionValue(definition, row.optionSlug);
        return value === null ? [] : [value];
      });
      return values.length > 0 ? values : null;
    }
    case 'NUMBER':
      return first.valueNumber;
    case 'TEXT':
      return first.valueText;
    case 'BOOL':
      return first.valueBool;
    case 'DIMENSIONS':
      if (
        first.valueLength === null ||
        first.valueWidth === null ||
        first.valueHeight === null
      ) {
        return null;
      }
      return {
        length: first.valueLength,
        width: first.valueWidth,
        height: first.valueHeight,
      };
    default:
      return null;
  }
}

/** Значение опции по slug; `null`, если опцию убрали из словаря. */
function optionValue(
  definition: AttributeDefinitionForPresentation,
  slug: string,
): string | null {
  return definition.options.find((option) => option.slug === slug)?.value ?? null;
}

const DIMENSION_KEYS = new Set(['length', 'width', 'height']);

function normalizeValue(
  definition: ScopedAttributeDefinition,
  raw: unknown,
): ProductAttributeRow[] {
  switch (definition.type) {
    case 'SELECT': {
      const option = resolveOption(definition, raw);
      return [optionRow(definition, option.id)];
    }
    case 'MULTISELECT': {
      if (!Array.isArray(raw)) {
        throw invalidValue(definition, 'нужен массив значений справочника');
      }
      const seen = new Set<string>();
      const rows: ProductAttributeRow[] = [];
      for (const item of raw) {
        const option = resolveOption(definition, item);
        if (!seen.has(option.id)) {
          seen.add(option.id);
          rows.push(optionRow(definition, option.id));
        }
      }
      return rows;
    }
    case 'NUMBER': {
      const value = assertNumber(definition, raw);
      return [emptyRow(definition, { valueNumber: value })];
    }
    case 'TEXT': {
      if (typeof raw !== 'string') {
        throw invalidValue(definition, 'нужна строка');
      }
      const value = raw.trim();
      if (value.length === 0 || value.length > MAX_ATTRIBUTE_TEXT_LENGTH) {
        throw invalidValue(definition, `длина текста — от 1 до ${MAX_ATTRIBUTE_TEXT_LENGTH}`);
      }
      return [emptyRow(definition, { valueText: value })];
    }
    case 'BOOL': {
      if (typeof raw !== 'boolean') {
        throw invalidValue(definition, 'нужно true или false');
      }
      return [emptyRow(definition, { valueBool: raw })];
    }
    case 'DIMENSIONS': {
      if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        throw invalidValue(definition, 'нужны длина, ширина и высота');
      }
      const source = raw as Record<string, unknown>;
      const keys = Object.keys(source);
      if (keys.length !== 3 || keys.some((key) => !DIMENSION_KEYS.has(key))) {
        throw invalidValue(definition, 'нужны длина, ширина и высота');
      }
      const length = assertNumber(definition, source.length, 'длина');
      const width = assertNumber(definition, source.width, 'ширина');
      const height = assertNumber(definition, source.height, 'высота');
      if (length <= 0 || width <= 0 || height <= 0) {
        throw invalidValue(definition, 'габариты должны быть положительными');
      }
      return [emptyRow(definition, { valueLength: length, valueWidth: width, valueHeight: height })];
    }
    default:
      throw invalidValue(definition, 'неизвестный тип');
  }
}

function resolveOption(definition: ScopedAttributeDefinition, raw: unknown): AttributeOptionRef {
  if (typeof raw !== 'string') {
    throw invalidValue(definition, 'нужен slug значения справочника');
  }
  const option = definition.options.find((item) => item.slug === raw && item.isActive);
  if (!option) {
    throw invalidValue(definition, `значение «${raw}» не из справочника`);
  }
  return option;
}

function assertNumber(
  definition: ScopedAttributeDefinition,
  raw: unknown,
  label = 'число',
): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || Math.abs(raw) > MAX_ATTRIBUTE_NUMBER) {
    throw invalidValue(definition, `${label}: конечное число в разумных пределах`);
  }
  return raw;
}

function optionRow(definition: ScopedAttributeDefinition, optionId: string): ProductAttributeRow {
  return emptyRow(definition, { optionId });
}

function emptyRow(
  definition: ScopedAttributeDefinition,
  values: Partial<Omit<ProductAttributeRow, 'definitionId'>>,
): ProductAttributeRow {
  return {
    definitionId: definition.id,
    optionId: values.optionId ?? null,
    valueText: values.valueText ?? null,
    valueNumber: values.valueNumber ?? null,
    valueBool: values.valueBool ?? null,
    valueLength: values.valueLength ?? null,
    valueWidth: values.valueWidth ?? null,
    valueHeight: values.valueHeight ?? null,
  };
}

function invalidValue(definition: ScopedAttributeDefinition, reason: string): DomainError {
  return DomainError.validation(
    'ATTRIBUTE_VALUE_INVALID',
    `Характеристика «${definition.code}»: ${reason}`,
    { code: definition.code, reason },
  );
}


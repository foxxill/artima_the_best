import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { MAX_ATTRIBUTE_NUMBER, type AttributeValueType } from './product-attributes.js';

/** Сколько кодов и значений в одном коде принимаем: защита от гигантских URL. */
export const MAX_ATTRIBUTE_FILTERS = 10;
export const MAX_ATTRIBUTE_FILTER_VALUES = 20;

export interface FilterableOption {
  readonly id: string;
  readonly slug: string;
  readonly isActive: boolean;
}

/** Подмножество определения, нужное фильтру: без валидации значения товара. */
export interface FilterableDefinition {
  readonly id: string;
  readonly code: string;
  readonly type: AttributeValueType;
  readonly isActive: boolean;
  readonly isFilterable: boolean;
  readonly options: readonly FilterableOption[];
}

export interface NumberRange {
  readonly min: number | null;
  readonly max: number | null;
}

/**
 * Нормализованный фильтр для SQL: `AND` между кодами, `OR` внутри кода.
 * `OPTION` — `SELECT`/`MULTISELECT`, `BOOL` — флаг, `NUMBER` — диапазоны (`1..3`, `1`, `..3`).
 */
export type AttributeFilter =
  | {
      readonly kind: 'OPTION';
      readonly definitionId: string;
      readonly code: string;
      readonly optionIds: readonly string[];
    }
  | {
      readonly kind: 'BOOL';
      readonly definitionId: string;
      readonly code: string;
      readonly value: boolean;
    }
  | {
      readonly kind: 'NUMBER';
      readonly definitionId: string;
      readonly code: string;
      readonly ranges: readonly NumberRange[];
    };

/** Причина ошибки фильтра: код определения и машинный `reason` для `details.attributes`. */
export interface AttributeFilterProblem {
  readonly code: string;
  readonly reason: string;
}

/**
 * Проверяет `attr[<код>]` по живому словарю и переводит в фильтры для SQL.
 * Разрешены только активные определения с `isFilterable`; `TEXT` и `DIMENSIONS`
 * фильтровать нечем (пока, до фасетов и UI в 4.1). Любая проблема — `422 VALIDATION_ERROR`.
 */
export function buildAttributeFilters(
  input: Readonly<Record<string, readonly string[]>>,
  definitions: readonly FilterableDefinition[],
): AttributeFilter[] {
  const codes = Object.keys(input);
  if (codes.length > MAX_ATTRIBUTE_FILTERS) {
    throw filterError([{ code: '*', reason: 'TOO_MANY_FILTERS' }]);
  }

  const byCode = new Map(
    definitions
      .filter((definition) => definition.isActive)
      .map((definition) => [definition.code, definition]),
  );
  const filters: AttributeFilter[] = [];
  const problems: AttributeFilterProblem[] = [];

  for (const code of codes) {
    const definition = byCode.get(code);
    if (!definition) {
      problems.push({ code, reason: 'UNKNOWN' });
      continue;
    }
    if (!definition.isFilterable) {
      problems.push({ code, reason: 'NOT_FILTERABLE' });
      continue;
    }

    const values = splitValues(input[code] ?? []);
    if (values.length > MAX_ATTRIBUTE_FILTER_VALUES) {
      problems.push({ code, reason: 'TOO_MANY_VALUES' });
      continue;
    }
    if (values.length === 0) {
      problems.push({ code, reason: 'EMPTY' });
      continue;
    }

    const filter = parseFilter(definition, values, problems);
    if (filter) {
      filters.push(filter);
    }
  }

  if (problems.length > 0) {
    throw filterError(problems.sort((left, right) => left.code.localeCompare(right.code)));
  }
  return filters;
}

/** Повторяющиеся параметры (`attr[x]=a&attr[x]=b`) и запятые внутри значения — один список. */
export function splitValues(values: readonly string[]): string[] {
  return [
    ...new Set(
      values
        .flatMap((value) => value.split(','))
        .map((value) => value.trim())
        .filter((value) => value.length > 0),
    ),
  ];
}

function parseFilter(
  definition: FilterableDefinition,
  values: readonly string[],
  problems: AttributeFilterProblem[],
): AttributeFilter | null {
  switch (definition.type) {
    case 'SELECT':
    case 'MULTISELECT': {
      const optionIds = values.flatMap((value) => {
        const option = definition.options.find((item) => item.isActive && item.slug === value);
        return option ? [option.id] : [];
      });
      if (optionIds.length !== values.length) {
        problems.push({ code: definition.code, reason: 'VALUE_INVALID' });
        return null;
      }
      return {
        kind: 'OPTION',
        definitionId: definition.id,
        code: definition.code,
        optionIds,
      };
    }
    case 'BOOL': {
      const value = values.length === 1 ? parseBoolean(values[0]) : null;
      if (value === null) {
        problems.push({ code: definition.code, reason: 'VALUE_INVALID' });
        return null;
      }
      return { kind: 'BOOL', definitionId: definition.id, code: definition.code, value };
    }
    case 'NUMBER': {
      const ranges: NumberRange[] = [];
      for (const value of values) {
        const range = parseNumberRange(value);
        if (!range) {
          problems.push({ code: definition.code, reason: 'VALUE_INVALID' });
          return null;
        }
        ranges.push(range);
      }
      return { kind: 'NUMBER', definitionId: definition.id, code: definition.code, ranges };
    }
    default:
      // TEXT/DIMENSIONS: точное совпадение текста и диапазон по трём осям — отдельная задача.
      problems.push({ code: definition.code, reason: 'UNSUPPORTED_TYPE' });
      return null;
  }
}

/** `true|false` со строгим регистром: `1` и `да` не принимаем. */
function parseBoolean(value: string | undefined): boolean | null {
  if (value === 'true') {
    return true;
  }
  if (value === 'false') {
    return false;
  }
  return null;
}

/**
 * `1` → точное значение, `1..3` → диапазон, `..3`/`1..` — открытый с одной стороны.
 * Пустой или перевёрнутый диапазон не принимается; сверхбольшие числа — тоже.
 */
function parseNumberRange(value: string): NumberRange | null {
  if (value.includes('..')) {
    const match = /^(-?\d+(?:\.\d+)?)?\.\.(-?\d+(?:\.\d+)?)?$/.exec(value);
    if (!match) {
      return null;
    }
    const min = match[1] === undefined ? null : Number(match[1]);
    const max = match[2] === undefined ? null : Number(match[2]);
    if (min === null && max === null) {
      return null;
    }
    if (!isFiniteNumber(min ?? max)) {
      return null;
    }
    if (min !== null && max !== null && min > max) {
      return null;
    }
    return { min, max };
  }

  const exact = Number(value);
  if (value.trim().length === 0 || !isFiniteNumber(exact)) {
    return null;
  }
  return { min: exact, max: exact };
}

function isFiniteNumber(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && Math.abs(value) <= MAX_ATTRIBUTE_NUMBER;
}

function filterError(problems: readonly AttributeFilterProblem[]): DomainError {
  return DomainError.validation('VALIDATION_ERROR', 'Фильтр по характеристикам содержит ошибки', {
    attributes: problems,
  });
}

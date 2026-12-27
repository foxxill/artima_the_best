import type {
  AttributeDimensions,
  AttributeValue,
  ProductAttributes,
  PublicTaxonomyDefinition,
} from '../../api/types';

/**
 * Значение характеристики в форме редактора: всё строками, чтобы react-hook-form
 * не приводил числа сам, а `bool` отличал «не задано» (`undefined`) от «нет» (`false`).
 */
export interface AttributeDraftValue {
  /** `SELECT`: slug выбранной опции. */
  readonly option?: string;
  /** `MULTISELECT`: slug’и выбранных опций. */
  readonly options?: readonly string[];
  /** `NUMBER`: число строкой. */
  readonly number?: string;
  /** `TEXT`: текст как есть. */
  readonly text?: string;
  /** `BOOL`: `undefined` — не задано, `false` — «нет». */
  readonly bool?: boolean;
  /** `DIMENSIONS`: длина, ширина и высота строками. */
  readonly length?: string;
  readonly width?: string;
  readonly height?: string;
}

/** Пустая заготовка значения по типу определения. */
export function emptyAttributeDraft(type: PublicTaxonomyDefinition['type']): AttributeDraftValue {
  switch (type) {
    case 'SELECT':
      return { option: '' };
    case 'MULTISELECT':
      return { options: [] };
    case 'NUMBER':
      return { number: '' };
    case 'TEXT':
      return { text: '' };
    case 'BOOL':
      return { bool: undefined };
    case 'DIMENSIONS':
      return { length: '', width: '', height: '' };
    default:
      return {};
  }
}

/** Значения из API → черновики формы: несовместимые значения становятся пустыми. */
export function toAttributeDrafts(
  definitions: readonly PublicTaxonomyDefinition[],
  values: ProductAttributes = {},
): Record<string, AttributeDraftValue> {
  const drafts: Record<string, AttributeDraftValue> = {};
  for (const definition of definitions) {
    drafts[definition.code] = toDraft(definition.type, values[definition.code]);
  }
  return drafts;
}

/**
 * Черновики формы → значения для API. Пустые значения и неполные габариты не отправляются:
 * сервер считает отсутствие кода «не задано», а `null` очищает значение.
 */
export function toAttributesPayload(
  definitions: readonly PublicTaxonomyDefinition[],
  drafts: Readonly<Record<string, AttributeDraftValue>>,
): ProductAttributes {
  const payload: Record<string, AttributeValue> = {};
  for (const definition of definitions) {
    const draft = drafts[definition.code];
    if (!draft) {
      continue;
    }
    const value = fromDraft(definition.type, draft);
    if (value !== null) {
      payload[definition.code] = value;
    }
  }
  return payload;
}

/** Названия обязательных характеристик без значения: подсказка до публикации. */
export function missingRequiredAttributeNames(
  definitions: readonly PublicTaxonomyDefinition[],
  values: ProductAttributes,
): string[] {
  return definitions
    .filter((definition) => definition.isRequired && values[definition.code] === undefined)
    .map((definition) => definition.name);
}

/** Коды из `details.missing` → названия; незнакомый код остаётся кодом. */
export function attributeNamesForCodes(
  definitions: readonly PublicTaxonomyDefinition[],
  codes: readonly string[],
): string[] {
  const names = new Map(definitions.map((definition) => [definition.code, definition.name]));
  return codes.map((code) => names.get(code) ?? code);
}

/** `details.missing` из `422 ATTRIBUTE_REQUIRED` → коды незаполненных характеристик. */
export function missingAttributeCodes(details: unknown): string[] {
  if (typeof details !== 'object' || details === null) {
    return [];
  }
  const missing = (details as Record<string, unknown>).missing;
  return Array.isArray(missing)
    ? missing.filter((code): code is string => typeof code === 'string')
    : [];
}

function toDraft(
  type: PublicTaxonomyDefinition['type'],
  value: AttributeValue | undefined,
): AttributeDraftValue {
  switch (type) {
    case 'SELECT':
      return { option: typeof value === 'string' ? value : '' };
    case 'MULTISELECT':
      return { options: isStringList(value) ? value : [] };
    case 'NUMBER':
      return { number: typeof value === 'number' ? String(value) : '' };
    case 'TEXT':
      return { text: typeof value === 'string' ? value : '' };
    case 'BOOL':
      return { bool: typeof value === 'boolean' ? value : undefined };
    case 'DIMENSIONS':
      return isDimensions(value)
        ? {
            length: String(value.length),
            width: String(value.width),
            height: String(value.height),
          }
        : { length: '', width: '', height: '' };
    default:
      return {};
  }
}

function fromDraft(
  type: PublicTaxonomyDefinition['type'],
  draft: AttributeDraftValue,
): AttributeValue | null {
  switch (type) {
    case 'SELECT': {
      const option = (draft.option ?? '').trim();
      return option.length > 0 ? option : null;
    }
    case 'MULTISELECT': {
      const options = (draft.options ?? []).filter((item) => item.trim().length > 0);
      return options.length > 0 ? options : null;
    }
    case 'NUMBER':
      return parseNumber(draft.number);
    case 'TEXT': {
      const text = (draft.text ?? '').trim();
      return text.length > 0 ? text : null;
    }
    case 'BOOL':
      return draft.bool === undefined ? null : draft.bool;
    case 'DIMENSIONS': {
      const length = parseNumber(draft.length);
      const width = parseNumber(draft.width);
      const height = parseNumber(draft.height);
      if (length === null || width === null || height === null) {
        return null;
      }
      return { length, width, height } satisfies AttributeDimensions;
    }
    default:
      return null;
  }
}

function parseNumber(value: string | undefined): number | null {
  const trimmed = (value ?? '').trim();
  if (trimmed.length === 0) {
    return null;
  }
  const parsed = Number(trimmed.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

function isStringList(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isDimensions(value: unknown): value is AttributeDimensions {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const source = value as Record<string, unknown>;
  return (
    typeof source.length === 'number' &&
    typeof source.width === 'number' &&
    typeof source.height === 'number'
  );
}

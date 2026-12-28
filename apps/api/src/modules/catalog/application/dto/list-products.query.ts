import { z } from 'zod';

const moneyMinor = z.coerce.number().int().min(0).max(1_000_000_000);

/** Теги приходят строкой `лимит,кастом`: нормализуем регистр и отсекаем пустые. */
export const tagsParam = z
  .string()
  .trim()
  .max(200)
  .optional()
  .transform((value) => {
    if (!value) {
      return undefined;
    }
    return [
      ...new Set(
        value
          .split(',')
          .map((tag) => tag.trim().toLowerCase())
          .filter((tag) => tag.length > 0),
      ),
    ];
  })
  .pipe(z.array(z.string().min(1).max(40)).max(5).optional());

/** Значение повторяющегося параметра: Express отдаёт строку или массив строк. */
function toValues(value: unknown): string[] {
  if (typeof value === 'string') {
    return [value];
  }
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string');
  }
  return [];
}

/**
 * Собирает `attr[<код>]` из query. Express 5 использует `query parser: simple`, поэтому
 * `?attr[material]=hlopok` приходит литеральным ключом; вложенный `attr` поддерживаем
 * для клиентов, которые сериализуют его объектом (`qs`) и для прямых вызовов схемы.
 */
export function collectAttributeQuery(raw: Readonly<Record<string, unknown>>): {
  readonly attributes: Record<string, string[]>;
  readonly rest: Record<string, unknown>;
} {
  const attributes: Record<string, string[]> = {};
  const rest: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(raw)) {
    const match = /^attr\[(.+)\]$/.exec(key);
    if (match) {
      const code = (match[1] ?? '').trim();
      if (code.length > 0) {
        attributes[code] = [...(attributes[code] ?? []), ...toValues(value)];
      }
      continue;
    }
    if (key === 'attr' && typeof value === 'object' && value !== null && !Array.isArray(value)) {
      for (const [code, nested] of Object.entries(value as Record<string, unknown>)) {
        const normalized = code.trim();
        if (normalized.length > 0) {
          attributes[normalized] = [...(attributes[normalized] ?? []), ...toValues(nested)];
        }
      }
      continue;
    }
    rest[key] = value;
  }

  return { attributes, rest };
}

/** `attr[<код>]`: код определения → значения (повторяющиеся ключи и запятые). */
const attributesParam = z
  .record(z.string().min(1).max(60), z.array(z.string().max(200)).min(1))
  .default({});

const listProductsQueryObject = z
  .object({
    category: z.string().trim().min(1).max(80).optional(),
    /** Slug мастерской: витрина `/shops/:slug` показывает только её товары. */
    shop: z.string().trim().min(1).max(60).optional(),
    /** OR-семантика: товар подходит, если у него есть хотя бы один из тегов. */
    tags: tagsParam,
    sort: z.enum(['new', 'price_asc', 'price_desc']).default('new'),
    minPriceMinor: moneyMinor.optional(),
    maxPriceMinor: moneyMinor.optional(),
    inStock: z.enum(['true', 'false']).default('false'),
    cursor: z.string().trim().min(1).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(48).default(24),
    /** Фильтры по характеристикам (этап 1.3): проверяются по словарю в `CatalogService`. */
    attributes: attributesParam,
  })
  .refine(
    (value) =>
      value.minPriceMinor === undefined ||
      value.maxPriceMinor === undefined ||
      value.minPriceMinor <= value.maxPriceMinor,
    { message: 'minPriceMinor не может быть больше maxPriceMinor' },
  );

/** Query листинга: перед валидацией раскладываем `attr[...]` в `attributes`. */
export const listProductsQuerySchema = z.preprocess((value) => {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  const { attributes, rest } = collectAttributeQuery(value as Record<string, unknown>);
  return Object.keys(attributes).length > 0 ? { ...rest, attributes } : rest;
}, listProductsQueryObject);

export type ListProductsQueryBody = z.infer<typeof listProductsQuerySchema>;

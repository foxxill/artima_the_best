import { z } from 'zod';
import { collectAttributeQuery, tagsParam } from './list-products.query.js';

const moneyMinor = z.coerce.number().int().min(0).max(1_000_000_000);

/** Режимы наличия (`CAT-03`): фильтр по режиму продажи, OR-семантика. */
const availabilityParam = z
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
          .map((item) => item.trim().toUpperCase())
          .filter((item) => item.length > 0),
      ),
    ];
  })
  .pipe(
    z
      .array(
        z.enum(['IN_STOCK', 'MADE_TO_ORDER', 'PREORDER', 'ONE_OF_A_KIND', 'LIMITED_EDITION']),
      )
      .max(5)
      .optional(),
  );

/** `attr[<код>]`: код определения → значения (повторяющиеся ключи и запятые). */
const attributesParam = z
  .record(z.string().min(1).max(60), z.array(z.string().max(200)).min(1))
  .default({});

const listingsQueryObject = z
  .object({
    /** Корень раздела: `/c/{category}`. */
    category: z.string().trim().min(1).max(80).optional(),
    /** Подкатегория: `/c/{category}/{sub}`; без `category` ищется по всему дереву. */
    sub: z.string().trim().min(1).max(80).optional(),
    /** OR-семантика: товар подходит, если у него есть хотя бы один из тегов. */
    tags: tagsParam,
    /** Бренд (slug мастерской): один на запрос, как и в адресе `/b/{brand}`. */
    brand: z.string().trim().min(1).max(60).optional(),
    /** Город бренда (`CAT-03`): сравнение без учёта регистра. */
    city: z.string().trim().min(1).max(120).optional(),
    /** Режимы наличия через запятую: `IN_STOCK,MADE_TO_ORDER`. */
    availability: availabilityParam,
    /** «Отправка в течение N дней» (`CAT-03`): срок отправки не больше N. */
    maxLeadDays: z.coerce.number().int().min(0).max(365).optional(),
    /** Сортировки `CAT-04`: «Рекомендуем» по умолчанию. */
    sort: z
      .enum(['recommended', 'new', 'price_asc', 'price_desc', 'fast_shipping'])
      .default('recommended'),
    minPriceMinor: moneyMinor.optional(),
    maxPriceMinor: moneyMinor.optional(),
    /** Совместимость с `GET /api/products`: «можно купить сейчас». */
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
export const listingsQuerySchema = z.preprocess((value) => {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  const { attributes, rest } = collectAttributeQuery(value as Record<string, unknown>);
  return Object.keys(attributes).length > 0 ? { ...rest, attributes } : rest;
}, listingsQueryObject);

export type ListingsQueryBody = z.infer<typeof listingsQuerySchema>;

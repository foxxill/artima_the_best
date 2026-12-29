import { z } from 'zod';

const moneyMinor = z.coerce.number().int().min(0).max(1_000_000_000);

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
 * Собирает `attr[<код>]` из query (этап 5.1): Express 5 с `query parser: simple`
 * отдаёт `?attr[material]=hlopok` литеральным ключом. Копия помощника каталога:
 * `search` не импортирует внутренности `catalog` (цикл через `index.ts`).
 */
function collectAttributeQuery(raw: Readonly<Record<string, unknown>>): {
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

/** Коды чипов, снятых пользователем: `category`, `price` или код определения. */
const skipParam = z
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
          .map((item) => item.trim())
          .filter((item) => item.length > 0),
      ),
    ];
  })
  .pipe(z.array(z.string().min(1).max(60)).max(10).optional());

/**
 * `q` намеренно не `min(1)`: пустой запрос — это `400` по контракту (MVP §7.8),
 * а не `422` валидации. Слишком длинный запрос — уже `422`.
 */
const searchQueryObject = z
  .object({
    q: z.string().trim().max(200).default(''),
    /** Зарезервирован под визуальный поиск (`AI-F05`, этап 5.2): в 5.1 не используется. */
    img: z.string().trim().max(200).optional(),
    category: z.string().trim().min(1).max(80).optional(),
    minPriceMinor: moneyMinor.optional(),
    maxPriceMinor: moneyMinor.optional(),
    inStock: z.enum(['true', 'false']).default('false'),
    /** Пагинации в поиске нет: top-N по RRF, курсор по `score` нестабилен. */
    limit: z.coerce.number().int().min(1).max(48).default(24),
    skip: skipParam,
    /** Явные фильтры по характеристикам (этап 5.1): перекрывают извлечённые чипы. */
    attributes: attributesParam,
  })
  .refine(
    (value) =>
      value.minPriceMinor === undefined ||
      value.maxPriceMinor === undefined ||
      value.minPriceMinor <= value.maxPriceMinor,
    { message: 'minPriceMinor не может быть больше maxPriceMinor' },
  );

/** Query поиска: перед валидацией раскладываем `attr[...]` в `attributes`. */
export const searchQuerySchema = z.preprocess((value) => {
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  const { attributes, rest } = collectAttributeQuery(value as Record<string, unknown>);
  return Object.keys(attributes).length > 0 ? { ...rest, attributes } : rest;
}, searchQueryObject);

export type SearchQueryBody = z.infer<typeof searchQuerySchema>;

export const similarQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(24).default(6),
});

export type SimilarQueryBody = z.infer<typeof similarQuerySchema>;

/** Подсказки строки поиска (`AI-F02`, этап 5.1): пустой `q` — пустые списки. */
export const suggestQuerySchema = z.object({
  q: z.string().trim().max(200).default(''),
  limit: z.coerce.number().int().min(1).max(10).default(5),
});

export type SuggestQueryBody = z.infer<typeof suggestQuerySchema>;

/** Разбор запроса без выдачи (`AI-F04`, этап 5.1): чипы с уверенностью. */
export const metaQuerySchema = z.object({
  q: z.string().trim().max(200).default(''),
  skip: skipParam,
});

export type MetaQueryBody = z.infer<typeof metaQuerySchema>;

/** Область интереса на фото (`AI-03`, этап 5.2): доли кадра 0…1. */
const cropSchema = z
  .object({
    x: z.coerce.number().min(0).max(1),
    y: z.coerce.number().min(0).max(1),
    width: z.coerce.number().min(0.05).max(1),
    height: z.coerce.number().min(0.05).max(1),
  })
  .refine((value) => value.x + value.width <= 1.0001 && value.y + value.height <= 1.0001, {
    message: 'Область интереса выходит за границы кадра',
  });

/**
 * Визуальный поиск (`AI-F05`, этап 5.2): `mediaId` приватного референса,
 * загруженного двухфазно с `purpose: SEARCH_REFERENCE`, и необязательное кадрирование.
 */
export const imageSearchSchema = z.object({
  mediaId: z.string().trim().min(1).max(64),
  crop: cropSchema.optional(),
});

export type ImageSearchBody = z.infer<typeof imageSearchSchema>;

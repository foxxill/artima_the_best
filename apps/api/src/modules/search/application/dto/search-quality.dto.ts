import { z } from 'zod';

/**
 * Обратная связь по выдаче (`AI-F10`, этап 5.3): «полезно / не то» + причина.
 * `queryId` — сохранённый разбор запроса (`SearchResult.queryId`), необязателен.
 */
export const searchFeedbackSchema = z.object({
  queryId: z.string().trim().min(1).max(64).optional(),
  query: z.string().trim().min(1).max(200),
  verdict: z.enum(['USEFUL', 'NOT_RELEVANT']),
  reason: z.string().trim().max(200).optional(),
  productId: z.string().trim().min(1).max(64).optional(),
});

export type SearchFeedbackBody = z.infer<typeof searchFeedbackSchema>;

/** Окно метрик консоли качества (`ADM-33`, этап 5.3): 1…90 дней, по умолчанию 30. */
export const qualityQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(90).default(30),
});

export type QualityQueryBody = z.infer<typeof qualityQuerySchema>;

/** Правка словаря синонимов (`ST-17`, этап 5.3): термины нормализует сервис. */
export const synonymsBodySchema = z.object({
  items: z
    .array(
      z.object({
        term: z.string().trim().min(1).max(120),
        canonical: z.string().trim().min(1).max(120),
        kind: z.enum(['SYNONYM', 'TRANSLIT', 'TYPO']).optional(),
        isActive: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(200),
});

export type SynonymsBody = z.infer<typeof synonymsBodySchema>;

/** Разметка golden set (`AI-A04`, этап 5.3): запрос и релевантные товары по порядку. */
export const goldenBodySchema = z.object({
  items: z
    .array(
      z.object({
        query: z.string().trim().min(1).max(200),
        expectedIds: z.array(z.string().trim().min(1).max(64)).max(50).default([]),
        note: z.string().trim().max(300).optional(),
        isActive: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(100),
});

export type GoldenBody = z.infer<typeof goldenBodySchema>;

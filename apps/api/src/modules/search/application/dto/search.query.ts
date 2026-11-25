import { z } from 'zod';

const moneyMinor = z.coerce.number().int().min(0).max(1_000_000_000);

/**
 * `q` намеренно не `min(1)`: пустой запрос — это `400` по контракту (MVP §7.8),
 * а не `422` валидации. Слишком длинный запрос — уже `422`.
 */
export const searchQuerySchema = z
  .object({
    q: z.string().trim().max(200).default(''),
    category: z.string().trim().min(1).max(80).optional(),
    minPriceMinor: moneyMinor.optional(),
    maxPriceMinor: moneyMinor.optional(),
    inStock: z.enum(['true', 'false']).default('false'),
    /** Пагинации в поиске нет: top-N по косинусу, курсор по `score` нестабилен. */
    limit: z.coerce.number().int().min(1).max(48).default(24),
  })
  .refine(
    (value) =>
      value.minPriceMinor === undefined ||
      value.maxPriceMinor === undefined ||
      value.minPriceMinor <= value.maxPriceMinor,
    { message: 'minPriceMinor не может быть больше maxPriceMinor' },
  );

export type SearchQueryBody = z.infer<typeof searchQuerySchema>;

export const similarQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(24).default(6),
});

export type SimilarQueryBody = z.infer<typeof similarQuerySchema>;

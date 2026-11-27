import { z } from 'zod';

const moneyMinor = z.coerce.number().int().min(0).max(1_000_000_000);

/** Теги приходят строкой `лимит,кастом`: нормализуем регистр и отсекаем пустые. */
const tagsParam = z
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

export const listProductsQuerySchema = z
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
  })
  .refine(
    (value) =>
      value.minPriceMinor === undefined ||
      value.maxPriceMinor === undefined ||
      value.minPriceMinor <= value.maxPriceMinor,
    { message: 'minPriceMinor не может быть больше maxPriceMinor' },
  );

export type ListProductsQueryBody = z.infer<typeof listProductsQuerySchema>;

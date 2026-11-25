import { z } from 'zod';

const moneyMinor = z.coerce.number().int().min(0).max(1_000_000_000);

export const listProductsQuerySchema = z
  .object({
    category: z.string().trim().min(1).max(80).optional(),
    /** Slug мастерской: витрина `/shops/:slug` показывает только её товары. */
    shop: z.string().trim().min(1).max(60).optional(),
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

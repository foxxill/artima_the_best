import { z } from 'zod';

export const adjustStockSchema = z.object({
  /** Поле обязательно: `null` — осознанное переключение в безлимит, а не «не менять». */
  stockQty: z.number().int().min(0).max(1_000_000).nullable(),
  note: z
    .string()
    .transform((value) => value.trim())
    .pipe(z.string().min(1).max(200))
    .optional(),
});

export type AdjustStockBody = z.infer<typeof adjustStockSchema>;

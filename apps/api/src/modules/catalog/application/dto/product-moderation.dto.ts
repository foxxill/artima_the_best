import { z } from 'zod';

/** Фильтр списка товаров для модерации: бренд, поиск по названию/адресу и признак скрытия. */
export const productModerationQuerySchema = z.object({
  shopId: z.string().trim().min(1).max(64).optional(),
  q: z.string().trim().max(200).optional(),
  hidden: z.enum(['true', 'false']).optional(),
});

export type ProductModerationQuery = z.infer<typeof productModerationQuerySchema>;

/** Решение модератора по товару: обязательность полей проверяет домен. */
export const productModerationSchema = z.object({
  internalReason: z.string().trim().max(1000).optional(),
  publicMessage: z.string().trim().max(1000).optional(),
});

export type ProductModerationBody = z.infer<typeof productModerationSchema>;

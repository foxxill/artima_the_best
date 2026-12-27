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

/** Фильтры очереди ручной модерации (этап 2.3): состояние, риск, давность и бренд. */
export const moderationQueueQuerySchema = z.object({
  state: z.enum(['PENDING', 'IN_REVIEW']).optional(),
  risk: z.enum(['HIGH', 'NEW_SHOP', 'LOW']).optional(),
  age: z.coerce.number().int().min(1).max(365).optional(),
  shopId: z.string().trim().min(1).max(64).optional(),
});

export type ModerationQueueQueryBody = z.infer<typeof moderationQueueQuerySchema>;

/**
 * Решение очереди: код причины и причины по полям — из словаря `ModerationReason`.
 * Словарь проверяет домен: отсутствие причины там, где она обязательна, — `422`.
 */
export const moderationDecisionSchema = z.object({
  decisionCode: z.string().trim().max(64).optional(),
  fieldReasons: z
    .record(z.string().trim().min(1).max(40), z.array(z.string().trim().min(1).max(64)).max(20))
    .optional(),
  internalReason: z.string().trim().max(1000).optional(),
  publicMessage: z.string().trim().max(1000).optional(),
});

export type ModerationDecisionBodySchema = z.infer<typeof moderationDecisionSchema>;

import { z } from 'zod';

/** Отзыв покупателя: оценка 1–5, текст необязателен и ограничен 2000 символами. */
export const upsertReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  text: z.string().trim().max(2000).nullable().optional(),
});

export type UpsertReviewBody = z.infer<typeof upsertReviewSchema>;

/**
 * Список отзывов для модерации (этап 3 «Демо v2»): по умолчанию скрытые —
 * именно их модератор возвращает на витрину. Курсор keyset-пагинации
 * проверяет сервис (`422 INVALID_CURSOR`).
 */
export const adminReviewListQuerySchema = z.object({
  status: z.enum(['HIDDEN', 'VISIBLE']).default('HIDDEN'),
  cursor: z.string().trim().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type AdminReviewListQueryBody = z.infer<typeof adminReviewListQuerySchema>;

/**
 * Решение модератора по отзыву: обязательность внутренней причины проверяет домен
 * (`422 MODERATION_REASON_REQUIRED`), публичное сообщение необязательно.
 */
export const reviewModerationSchema = z.object({
  internalReason: z.string().trim().max(1000).optional(),
  publicMessage: z.string().trim().max(1000).optional(),
});

export type ReviewModerationBody = z.infer<typeof reviewModerationSchema>;

/**
 * Ответ бренда на отзыв (этап 8 «Кабинеты v1»): текст 2–2000 после trim.
 * Минимум проверяем здесь, чтобы пробельное сообщение не дошло до БД.
 */
export const replyToReviewSchema = z.object({
  text: z.string().trim().min(2, 'Ответ: от 2 до 2000 символов').max(2000, 'Ответ не длиннее 2000 символов'),
});

export type ReplyToReviewBody = z.infer<typeof replyToReviewSchema>;

/** Список отзывов бренда: курсор keyset-пагинации проверяет сервис (`422 INVALID_CURSOR`). */
export const sellerReviewListQuerySchema = z.object({
  cursor: z.string().trim().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export type SellerReviewListQueryBody = z.infer<typeof sellerReviewListQuerySchema>;

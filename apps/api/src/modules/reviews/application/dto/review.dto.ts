import { z } from 'zod';

/** Отзыв покупателя: оценка 1–5, текст необязателен и ограничен 2000 символами. */
export const upsertReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  text: z.string().trim().max(2000).nullable().optional(),
});

export type UpsertReviewBody = z.infer<typeof upsertReviewSchema>;

/**
 * Решение модератора по отзыву: обязательность внутренней причины проверяет домен
 * (`422 MODERATION_REASON_REQUIRED`), публичное сообщение необязательно.
 */
export const reviewModerationSchema = z.object({
  internalReason: z.string().trim().max(1000).optional(),
  publicMessage: z.string().trim().max(1000).optional(),
});

export type ReviewModerationBody = z.infer<typeof reviewModerationSchema>;

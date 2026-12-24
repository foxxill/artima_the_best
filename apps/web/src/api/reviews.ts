import { apiRequest } from './client';
import type {
  OwnReview,
  ReviewEligibility,
  ReviewList,
  ReviewModerationInput,
  UpsertReviewInput,
} from './types';

/** Видимые отзывы товара со средней оценкой (этап 9 «Демо v1»). */
export function listReviews(productId: string): Promise<ReviewList> {
  return apiRequest<ReviewList>(`/products/${encodeURIComponent(productId)}/reviews`);
}

/** Право на отзыв и свой отзыв; гостю API отвечает `{ canReview: false, review: null }`. */
export function getReviewEligibility(productId: string): Promise<ReviewEligibility> {
  return apiRequest<ReviewEligibility>(
    `/products/${encodeURIComponent(productId)}/reviews/eligibility`,
  );
}

/** Создаёт или обновляет отзыв текущего покупателя (идемпотентно по паре автор+товар). */
export function upsertReview(productId: string, input: UpsertReviewInput): Promise<OwnReview> {
  return apiRequest<OwnReview>(`/products/${encodeURIComponent(productId)}/reviews`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

/** Скрытие отзыва модератором: внутренняя причина обязательна. */
export function hideReview(reviewId: string, input: ReviewModerationInput): Promise<void> {
  return apiRequest<void>(`/admin/reviews/${encodeURIComponent(reviewId)}/hide`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

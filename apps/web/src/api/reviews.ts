import { apiRequest } from './client';
import type {
  AdminReviewItem,
  AdminReviewList,
  AdminReviewListQuery,
  OwnReview,
  OwnReviewListItem,
  ReplyToReviewInput,
  ReviewEligibility,
  ReviewList,
  ReviewModerationInput,
  ReviewReply,
  SellerReviewList,
  UpsertReviewInput,
} from './types';

/** Видимые отзывы товара со средней оценкой (этап 9 «Демо v1»). */
export function listReviews(productId: string): Promise<ReviewList> {
  return apiRequest<ReviewList>(`/products/${encodeURIComponent(productId)}/reviews`);
}

/** Свои отзывы покупателя для личного кабинета (этап 1 «Кабинеты v1»). */
export function listMyReviews(): Promise<OwnReviewListItem[]> {
  return apiRequest<OwnReviewListItem[]>('/me/reviews');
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

/** Список отзывов для модерации (этап 3 «Демо v2»): без параметров API отдаёт скрытые. */
export function listAdminReviews(query: AdminReviewListQuery = {}): Promise<AdminReviewList> {
  const params = new URLSearchParams();
  if (query.status) {
    params.set('status', query.status);
  }
  if (query.cursor) {
    params.set('cursor', query.cursor);
  }
  if (query.limit !== undefined) {
    params.set('limit', String(query.limit));
  }
  const search = params.toString();
  return apiRequest<AdminReviewList>(`/admin/reviews${search ? `?${search}` : ''}`);
}

/** Возврат отзыва на витрину: внутренняя причина обязательна. */
export function restoreReview(
  reviewId: string,
  input: ReviewModerationInput,
): Promise<AdminReviewItem> {
  return apiRequest<AdminReviewItem>(
    `/admin/reviews/${encodeURIComponent(reviewId)}/restore`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

/** Отзывы бренда в кабинете (этап 8 «Кабинеты v1»): все статусы, keyset-курсор. */
export function listSellerReviews(
  query: { readonly cursor?: string; readonly limit?: number } = {},
): Promise<SellerReviewList> {
  const params = new URLSearchParams();
  if (query.cursor) {
    params.set('cursor', query.cursor);
  }
  if (query.limit !== undefined) {
    params.set('limit', String(query.limit));
  }
  const search = params.toString();
  return apiRequest<SellerReviewList>(`/seller/reviews${search ? `?${search}` : ''}`);
}

/** Ответ бренда на отзыв: один ответ на отзыв, повторный вызов меняет текст. */
export function replyToReview(
  reviewId: string,
  input: ReplyToReviewInput,
): Promise<ReviewReply> {
  return apiRequest<ReviewReply>(`/seller/reviews/${encodeURIComponent(reviewId)}/reply`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

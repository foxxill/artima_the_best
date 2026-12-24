import type {
  ReviewAction,
  ReviewRecord,
  ReviewStatus,
  UpsertReviewData,
} from './review.entity.js';

/** Данные решения модератора по отзыву: пишутся в событие вместе со статусом. */
export interface ReviewModerationData {
  readonly action: ReviewAction;
  readonly actorUserId: string;
  readonly internalReason: string;
  readonly publicMessage: string | null;
}

export abstract class ReviewRepository {
  /** Видимые отзывы товара: сначала новые. */
  abstract listVisibleByProduct(productId: string): Promise<ReviewRecord[]>;

  abstract findByAuthorAndProduct(
    authorUserId: string,
    productId: string,
  ): Promise<ReviewRecord | null>;

  abstract findById(id: string): Promise<ReviewRecord | null>;

  /**
   * Создаёт отзыв или обновляет существующий (`@@unique([authorUserId, productId])`).
   * Статус `HIDDEN` при правке сохраняется: автор не может вернуть скрытый отзыв.
   */
  abstract upsert(data: UpsertReviewData): Promise<ReviewRecord>;

  /** Смена статуса и запись события одной транзакцией; `null` — отзыва нет. */
  abstract setStatus(
    id: string,
    status: ReviewStatus,
    data: ReviewModerationData,
  ): Promise<ReviewRecord | null>;
}

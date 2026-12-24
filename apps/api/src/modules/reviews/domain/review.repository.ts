import type {
  ModerationCursor,
  ModerationReviewRecord,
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

/** Параметры списка модерации: фильтр статуса, keyset-курсор и размер страницы. */
export interface ModerationReviewQuery {
  readonly status: ReviewStatus;
  readonly cursor?: ModerationCursor;
  readonly limit: number;
}

/** Страница списка модерации: строки с последним событием и курсор следующей страницы. */
export interface ModerationReviewPage {
  readonly rows: readonly ModerationReviewRecord[];
  readonly nextCursor: string | null;
}

export abstract class ReviewRepository {
  /** Видимые отзывы товара: сначала новые. */
  abstract listVisibleByProduct(productId: string): Promise<ReviewRecord[]>;

  /**
   * Отзывы покупателя (этап 1 «Кабинеты v1»): все статусы, включая `HIDDEN`,
   * порядок `updatedAt DESC, id DESC`, не больше `limit` записей.
   */
  abstract listByAuthor(authorUserId: string, limit: number): Promise<ReviewRecord[]>;

  /**
   * Отзывы для админки (этап 3 «Демо v2»): фильтр по статусу, порядок `updatedAt DESC, id DESC`,
   * к каждой строке — последнее событие модерации, если оно было.
   */
  abstract listForModeration(query: ModerationReviewQuery): Promise<ModerationReviewPage>;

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

import { DomainError } from '../../../shared/kernel/errors/domain-error.js';

export const REVIEW_STATUSES = ['VISIBLE', 'HIDDEN'] as const;

export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export type ReviewAction = 'HIDE' | 'RESTORE';

/** Отзыв в хранилище: id чужих модулей без FK, имя автора — снимок на момент написания. */
export interface ReviewRecord {
  readonly id: string;
  readonly productId: string;
  readonly shopId: string;
  readonly authorUserId: string;
  readonly orderId: string;
  readonly authorName: string;
  readonly rating: number;
  readonly text: string | null;
  readonly status: ReviewStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Данные создания и обновления отзыва: статус при правке не меняется. */
export interface UpsertReviewData {
  readonly productId: string;
  readonly shopId: string;
  readonly authorUserId: string;
  readonly orderId: string;
  readonly authorName: string;
  readonly rating: number;
  readonly text: string | null;
}

/** Событие модерации в хранилище: причина и публичное сообщение решения. */
export interface ReviewModerationEventRecord {
  readonly id: string;
  readonly reviewId: string;
  readonly action: ReviewAction;
  readonly internalReason: string | null;
  readonly publicMessage: string | null;
  readonly actorUserId: string;
  readonly createdAt: Date;
}

/** Отзыв в списке модерации вместе с последним решением (этап 3 «Демо v2»). */
export interface ModerationReviewRecord {
  readonly review: ReviewRecord;
  readonly lastEvent: ReviewModerationEventRecord | null;
}

/** Ответ бренда на отзыв (этап 8 «Кабинеты v1»): один на отзыв. */
export interface ReviewReplyRecord {
  readonly id: string;
  readonly reviewId: string;
  readonly shopId: string;
  readonly authorUserId: string;
  readonly text: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Отзыв вместе с ответом бренда: публичная выдача и кабинет бренда. */
export interface ReviewWithReply {
  readonly review: ReviewRecord;
  readonly reply: ReviewReplyRecord | null;
}

/** Ключ keyset-курсора списка бренда: порядок `createdAt DESC, id DESC`. */
export interface SellerReviewCursor {
  readonly createdAt: Date;
  readonly id: string;
}

/** Ключ keyset-курсора списка модерации: порядок `updatedAt DESC, id DESC`. */
export interface ModerationCursor {
  readonly updatedAt: Date;
  readonly id: string;
}

/**
 * Публичное имя автора: первая буква отображаемого имени заглавная и точка.
 * `anna.petrova@example.com` → `A.` (этап 9 «Демо v1»).
 */
export function toAuthorName(displayName: string | null): string {
  const first = (displayName ?? '').trim().charAt(0);
  return first.length > 0 ? `${first.toLocaleUpperCase('ru-RU')}.` : 'П.';
}

/**
 * Причина модерации отзыва обязательна для любого решения; публичное сообщение
 * необязательно и хранится только в событии (этап 9 «Демо v1»).
 */
export function assertReviewModerationNotes(
  action: ReviewAction,
  notes: { readonly internalReason: string | null },
): void {
  if (!hasText(notes.internalReason)) {
    throw DomainError.validation(
      'MODERATION_REASON_REQUIRED',
      'Укажите внутреннюю причину решения',
      { action },
    );
  }
}

function hasText(value: string | null): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

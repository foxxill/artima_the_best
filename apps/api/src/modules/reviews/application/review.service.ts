import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { CatalogService } from '../../catalog/index.js';
import { OrderService } from '../../orders/index.js';
import { UsersService } from '../../users/index.js';
import {
  assertReviewModerationNotes,
  toAuthorName,
  type ReviewAction,
  type ReviewRecord,
  type ReviewStatus,
} from '../domain/review.entity.js';
import { ReviewRepository } from '../domain/review.repository.js';
import type { ReviewModerationBody, UpsertReviewBody } from './dto/review.dto.js';

/** Публичный отзыв: без автора-аккаунта, заказа и служебных полей. */
export interface ReviewView {
  readonly id: string;
  readonly authorName: string;
  readonly rating: number;
  readonly text: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Свой отзыв: дополнительно статус, чтобы автор видел, что отзыв скрыт. */
export interface OwnReviewView extends ReviewView {
  readonly status: ReviewStatus;
}

/** Ответ публичного списка отзывов: средняя оценка только по видимым. */
export interface ReviewList {
  readonly items: readonly ReviewView[];
  readonly count: number;
  readonly average: number | null;
}

/** Право на отзыв и свой текущий отзыв для формы на странице товара. */
export interface ReviewEligibility {
  readonly canReview: boolean;
  readonly review: OwnReviewView | null;
}

/** Отзыв в ответе модерации: полные поля для админских действий. */
export type AdminReviewView = ReviewRecord;

/**
 * Отзывы покупателей (этап 9 «Демо v1»): отзыв доступен только после получения
 * заказа, один на пару автор + товар; скрытый модератором не входит в выдачу и
 * среднюю оценку, а правка автором не снимает скрытие.
 */
@Injectable()
export class ReviewService {
  constructor(
    private readonly reviews: ReviewRepository,
    private readonly catalog: CatalogService,
    private readonly orders: OrderService,
    private readonly users: UsersService,
  ) {}

  async list(productId: string): Promise<ReviewList> {
    await this.requireVisibleProduct(productId);
    const rows = await this.reviews.listVisibleByProduct(productId);
    const items = rows.map(toReviewView);
    const count = items.length;
    const average =
      count === 0
        ? null
        : Math.round((rows.reduce((sum, row) => sum + row.rating, 0) / count) * 10) / 10;
    return { items, count, average };
  }

  /**
   * Гость получает `200 { canReview: false, review: null }`: страница товара
   * публичная и не должна провоцировать `401`. Свой отзыв возвращается даже
   * скрытым — форма показывает статус.
   */
  async eligibility(
    userId: string | undefined,
    productId: string,
  ): Promise<ReviewEligibility> {
    await this.requireVisibleProduct(productId);
    if (!userId) {
      return { canReview: false, review: null };
    }
    const purchase = await this.orders.findCompletedPurchase(userId, productId);
    const own = await this.reviews.findByAuthorAndProduct(userId, productId);
    return { canReview: purchase !== null, review: own ? toOwnReviewView(own) : null };
  }

  async upsert(
    userId: string,
    productId: string,
    body: UpsertReviewBody,
  ): Promise<OwnReviewView> {
    await this.requireVisibleProduct(productId);
    const purchase = await this.orders.findCompletedPurchase(userId, productId);
    if (!purchase) {
      throw DomainError.forbidden(
        'PURCHASE_REQUIRED',
        'Отзыв можно оставить только после получения заказа',
      );
    }

    const profile = await this.users.getProfile(userId);
    const text = body.text && body.text.trim().length > 0 ? body.text.trim() : null;
    const saved = await this.reviews.upsert({
      productId,
      shopId: purchase.shopId,
      authorUserId: userId,
      orderId: purchase.orderId,
      authorName: toAuthorName(profile.displayName),
      rating: body.rating,
      text,
    });
    return toOwnReviewView(saved);
  }

  hide(
    adminUserId: string,
    reviewId: string,
    body: ReviewModerationBody,
  ): Promise<AdminReviewView> {
    return this.moderate(adminUserId, reviewId, 'HIDE', body);
  }

  restore(
    adminUserId: string,
    reviewId: string,
    body: ReviewModerationBody,
  ): Promise<AdminReviewView> {
    return this.moderate(adminUserId, reviewId, 'RESTORE', body);
  }

  private async moderate(
    adminUserId: string,
    reviewId: string,
    action: ReviewAction,
    body: ReviewModerationBody,
  ): Promise<AdminReviewView> {
    const existing = await this.reviews.findById(reviewId);
    if (!existing) {
      throw DomainError.notFound('REVIEW_NOT_FOUND', 'Отзыв не найден');
    }

    const internalReason = body.internalReason?.trim() || null;
    assertReviewModerationNotes(action, { internalReason: internalReason ?? '' });
    const publicMessage = body.publicMessage?.trim() || null;

    const updated = await this.reviews.setStatus(
      reviewId,
      action === 'HIDE' ? 'HIDDEN' : 'VISIBLE',
      {
        action,
        actorUserId: adminUserId,
        internalReason: internalReason ?? '',
        publicMessage,
      },
    );
    if (!updated) {
      throw DomainError.notFound('REVIEW_NOT_FOUND', 'Отзыв не найден');
    }
    return updated;
  }

  /** Скрытый или снятый товар отзывов не показывает — `404 PRODUCT_NOT_FOUND`. */
  private async requireVisibleProduct(productId: string): Promise<void> {
    const visible = await this.catalog.getListItemsByIds([productId]);
    if (visible.length === 0) {
      throw DomainError.notFound('PRODUCT_NOT_FOUND', 'Товар не найден');
    }
  }
}

function toReviewView(row: ReviewRecord): ReviewView {
  return {
    id: row.id,
    authorName: row.authorName,
    rating: row.rating,
    text: row.text,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toOwnReviewView(row: ReviewRecord): OwnReviewView {
  return { ...toReviewView(row), status: row.status };
}

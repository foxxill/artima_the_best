import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import { CatalogService } from '../../catalog/index.js';
import { OrderService } from '../../orders/index.js';
import { ShopsService } from '../../shops/index.js';
import { UsersService } from '../../users/index.js';
import { decodeModerationCursor } from '../domain/moderation-cursor.js';
import {
  assertReviewModerationNotes,
  toAuthorName,
  type ReviewAction,
  type ReviewRecord,
  type ReviewStatus,
} from '../domain/review.entity.js';
import { ReviewRepository } from '../domain/review.repository.js';
import type {
  AdminReviewListQueryBody,
  ReviewModerationBody,
  UpsertReviewBody,
} from './dto/review.dto.js';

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

/** Последнее решение модератора в списке админки: кто, когда и почему. */
export interface AdminReviewEventView {
  readonly action: ReviewAction;
  readonly internalReason: string | null;
  readonly publicMessage: string | null;
  readonly actorUserId: string;
  readonly createdAt: Date;
}

/**
 * Отзыв в списке модерации (этап 3 «Демо v2»): названия товара и бренда приходят
 * из публичных портов `catalog`/`shops`, поэтому для скрытого товара — `null`.
 */
export interface AdminReviewListItem {
  readonly id: string;
  readonly productId: string;
  readonly productTitle: string | null;
  readonly shopId: string;
  readonly shopName: string | null;
  readonly authorName: string;
  readonly rating: number;
  readonly text: string | null;
  readonly status: ReviewStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly lastEvent: AdminReviewEventView | null;
}

/** Страница списка модерации: keyset-курсор по `updatedAt DESC, id DESC`. */
export interface AdminReviewList {
  readonly items: readonly AdminReviewListItem[];
  readonly nextCursor: string | null;
}

/**
 * Отзыв в личном кабинете покупателя (этап 1 «Кабинеты v1»): без `authorUserId` и `orderId`,
 * названия товара и бренда — из публичных портов, у скрытого товара `null`.
 */
export interface OwnReviewListItem {
  readonly id: string;
  readonly productId: string;
  readonly productTitle: string | null;
  readonly productSlug: string | null;
  readonly shopId: string;
  readonly shopName: string | null;
  readonly shopSlug: string | null;
  readonly rating: number;
  readonly text: string | null;
  readonly status: ReviewStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Сколько своих отзывов отдаёт кабинет: список без пагинации. */
const OWN_REVIEWS_LIMIT = 100;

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
    private readonly shops: ShopsService,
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

  /**
   * Список отзывов для модерации (этап 3 «Демо v2»): скрытые по умолчанию.
   * Названия товара и бренда берутся через публичные порты, чужих таблиц не читаем:
   * скрытый или удалённый товар даёт `productTitle: null`.
   */
  async listForModeration(query: AdminReviewListQueryBody): Promise<AdminReviewList> {
    const cursor = query.cursor ? decodeModerationCursor(query.cursor) : undefined;
    if (query.cursor && !cursor) {
      throw DomainError.validation('INVALID_CURSOR', 'Некорректный курсор страницы');
    }

    const page = await this.reviews.listForModeration({
      status: query.status,
      ...(cursor ? { cursor } : {}),
      limit: query.limit,
    });
    if (page.rows.length === 0) {
      return { items: [], nextCursor: page.nextCursor };
    }

    const productIds = [...new Set(page.rows.map((row) => row.review.productId))];
    const shopIds = [...new Set(page.rows.map((row) => row.review.shopId))];
    const [products, shops] = await Promise.all([
      this.catalog.getListItemsByIds(productIds),
      shopIds.length > 0 ? this.shops.getShopsByIds(shopIds) : Promise.resolve([]),
    ]);
    const titleById = new Map(products.map((product) => [product.id, product.title]));
    const shopNameById = new Map(shops.map((shop) => [shop.id, shop.name]));

    const items = page.rows.map(({ review, lastEvent }): AdminReviewListItem => ({
      id: review.id,
      productId: review.productId,
      productTitle: titleById.get(review.productId) ?? null,
      shopId: review.shopId,
      shopName: shopNameById.get(review.shopId) ?? null,
      authorName: review.authorName,
      rating: review.rating,
      text: review.text,
      status: review.status,
      createdAt: review.createdAt,
      updatedAt: review.updatedAt,
      lastEvent: lastEvent
        ? {
            action: lastEvent.action,
            internalReason: lastEvent.internalReason,
            publicMessage: lastEvent.publicMessage,
            actorUserId: lastEvent.actorUserId,
            createdAt: lastEvent.createdAt,
          }
        : null,
    }));

    return { items, nextCursor: page.nextCursor };
  }

  /**
   * Свои отзывы для личного кабинета (этап 1 «Кабинеты v1»): любой статус, включая
   * `HIDDEN`. Названия товара и бренда — из публичных портов `catalog`/`shops`;
   * скрытый товар остаётся в списке, но с `productTitle: null` и `productSlug: null`.
   */
  async listMine(userId: string): Promise<OwnReviewListItem[]> {
    const rows = await this.reviews.listByAuthor(userId, OWN_REVIEWS_LIMIT);
    if (rows.length === 0) {
      return [];
    }

    const productIds = [...new Set(rows.map((row) => row.productId))];
    const shopIds = [...new Set(rows.map((row) => row.shopId))];
    const [products, shops] = await Promise.all([
      this.catalog.getListItemsByIds(productIds),
      shopIds.length > 0 ? this.shops.getShopsByIds(shopIds) : Promise.resolve([]),
    ]);
    const productById = new Map(products.map((product) => [product.id, product]));
    const shopNameById = new Map(shops.map((shop) => [shop.id, shop.name]));
    const shopSlugById = new Map(shops.map((shop) => [shop.id, shop.slug]));

    return rows.map((row): OwnReviewListItem => {
      const product = productById.get(row.productId);
      return {
        id: row.id,
        productId: row.productId,
        productTitle: product?.title ?? null,
        productSlug: product?.slug ?? null,
        shopId: row.shopId,
        shopName: shopNameById.get(row.shopId) ?? null,
        shopSlug: shopSlugById.get(row.shopId) ?? null,
        rating: row.rating,
        text: row.text,
        status: row.status,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      };
    });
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

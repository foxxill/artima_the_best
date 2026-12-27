import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { encodeModerationCursor } from '../domain/moderation-cursor.js';
import { encodeSellerReviewCursor } from '../domain/seller-review-cursor.js';
import type {
  ReviewModerationEventRecord,
  ReviewRecord,
  ReviewReplyRecord,
  ReviewStatus,
  ReviewWithReply,
  UpsertReviewData,
} from '../domain/review.entity.js';
import {
  ReviewRepository,
  type ModerationReviewPage,
  type ModerationReviewQuery,
  type ReviewModerationData,
  type SellerReviewPage,
  type SellerReviewQuery,
  type UpsertReviewReplyData,
} from '../domain/review.repository.js';

interface ReviewRow {
  id: string;
  productId: string;
  shopId: string;
  authorUserId: string;
  orderId: string;
  authorName: string;
  rating: number;
  text: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

interface ModerationEventRow {
  id: string;
  reviewId: string;
  action: string;
  internalReason: string | null;
  publicMessage: string | null;
  actorUserId: string;
  createdAt: Date;
}

@Injectable()
export class PrismaReviewRepository extends ReviewRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listVisibleWithReplies(productId: string): Promise<ReviewWithReply[]> {
    const rows = await this.prisma.review.findMany({
      where: { productId, status: 'VISIBLE' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: { reply: true },
    });
    return rows.map((row) => ({
      review: toReview(row),
      reply: row.reply ? toReply(row.reply) : null,
    }));
  }

  async listByShop(query: SellerReviewQuery): Promise<SellerReviewPage> {
    const { cursor } = query;
    const rows = await this.prisma.review.findMany({
      where: {
        shopId: query.shopId,
        // Keyset по паре `(createdAt, id)`: отзывы с одинаковым временем не теряются.
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.createdAt } },
                { createdAt: cursor.createdAt, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      include: { reply: true },
    });

    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    const hasMore = rows.length > query.limit;

    return {
      rows: page.map((row) => ({
        review: toReview(row),
        reply: row.reply ? toReply(row.reply) : null,
      })),
      nextCursor:
        hasMore && last
          ? encodeSellerReviewCursor({ createdAt: last.createdAt, id: last.id })
          : null,
    };
  }

  findReplyByReview(reviewId: string): Promise<ReviewReplyRecord | null> {
    return this.prisma.reviewReply
      .findUnique({ where: { reviewId } })
      .then((row) => (row ? toReply(row) : null));
  }

  async upsertReply(data: UpsertReviewReplyData): Promise<ReviewReplyRecord> {
    const row = await this.prisma.reviewReply.upsert({
      where: { reviewId: data.reviewId },
      create: {
        reviewId: data.reviewId,
        shopId: data.shopId,
        authorUserId: data.authorUserId,
        text: data.text,
      },
      update: { text: data.text, authorUserId: data.authorUserId },
    });
    return toReply(row);
  }

  async listByAuthor(authorUserId: string, limit: number): Promise<ReviewRecord[]> {
    const rows = await this.prisma.review.findMany({
      where: { authorUserId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });
    return rows.map(toReview);
  }

  async listForModeration(query: ModerationReviewQuery): Promise<ModerationReviewPage> {
    const { cursor } = query;
    const rows = await this.prisma.review.findMany({
      where: {
        status: query.status,
        // Keyset по паре `(updatedAt, id)`: отзывы с одинаковым временем правки не теряются.
        ...(cursor
          ? {
              OR: [
                { updatedAt: { lt: cursor.updatedAt } },
                { updatedAt: cursor.updatedAt, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: query.limit + 1,
      include: {
        events: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1 },
      },
    });

    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    const hasMore = rows.length > query.limit;

    return {
      rows: page.map((row) => ({
        review: toReview(row),
        lastEvent: row.events[0] ? toModerationEvent(row.events[0]) : null,
      })),
      nextCursor:
        hasMore && last
          ? encodeModerationCursor({ updatedAt: last.updatedAt, id: last.id })
          : null,
    };
  }

  async findByAuthorAndProduct(
    authorUserId: string,
    productId: string,
  ): Promise<ReviewRecord | null> {
    const row = await this.prisma.review.findUnique({
      where: { authorUserId_productId: { authorUserId, productId } },
    });
    return row ? toReview(row) : null;
  }

  async findById(id: string): Promise<ReviewRecord | null> {
    const row = await this.prisma.review.findUnique({ where: { id } });
    return row ? toReview(row) : null;
  }

  async upsert(data: UpsertReviewData): Promise<ReviewRecord> {
    // `update` не трогает `status`: правка скрытого отзыва не возвращает его в витрину.
    const row = await this.prisma.review.upsert({
      where: {
        authorUserId_productId: {
          authorUserId: data.authorUserId,
          productId: data.productId,
        },
      },
      create: {
        productId: data.productId,
        shopId: data.shopId,
        authorUserId: data.authorUserId,
        orderId: data.orderId,
        authorName: data.authorName,
        rating: data.rating,
        text: data.text,
      },
      update: {
        shopId: data.shopId,
        orderId: data.orderId,
        authorName: data.authorName,
        rating: data.rating,
        text: data.text,
      },
    });
    return toReview(row);
  }

  setStatus(
    id: string,
    status: ReviewStatus,
    data: ReviewModerationData,
  ): Promise<ReviewRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.review.findUnique({ where: { id }, select: { id: true } });
      if (!existing) {
        return null;
      }

      await tx.review.update({ where: { id }, data: { status } });
      await tx.reviewModerationEvent.create({
        data: {
          reviewId: id,
          action: data.action,
          internalReason: data.internalReason,
          publicMessage: data.publicMessage,
          actorUserId: data.actorUserId,
        },
      });

      const row = await tx.review.findUnique({ where: { id } });
      return row ? toReview(row) : null;
    });
  }
}

function toModerationEvent(row: ModerationEventRow): ReviewModerationEventRecord {
  return {
    id: row.id,
    reviewId: row.reviewId,
    action: row.action === 'RESTORE' ? 'RESTORE' : 'HIDE',
    internalReason: row.internalReason,
    publicMessage: row.publicMessage,
    actorUserId: row.actorUserId,
    createdAt: row.createdAt,
  };
}

function toReply(row: {
  id: string;
  reviewId: string;
  shopId: string;
  authorUserId: string;
  text: string;
  createdAt: Date;
  updatedAt: Date;
}): ReviewReplyRecord {
  return {
    id: row.id,
    reviewId: row.reviewId,
    shopId: row.shopId,
    authorUserId: row.authorUserId,
    text: row.text,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toReview(row: ReviewRow): ReviewRecord {
  return {
    id: row.id,
    productId: row.productId,
    shopId: row.shopId,
    authorUserId: row.authorUserId,
    orderId: row.orderId,
    authorName: row.authorName,
    rating: row.rating,
    text: row.text,
    status: row.status === 'HIDDEN' ? 'HIDDEN' : 'VISIBLE',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

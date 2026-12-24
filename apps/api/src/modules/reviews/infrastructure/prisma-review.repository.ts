import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type {
  ReviewRecord,
  ReviewStatus,
  UpsertReviewData,
} from '../domain/review.entity.js';
import { ReviewRepository, type ReviewModerationData } from '../domain/review.repository.js';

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

@Injectable()
export class PrismaReviewRepository extends ReviewRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listVisibleByProduct(productId: string): Promise<ReviewRecord[]> {
    const rows = await this.prisma.review.findMany({
      where: { productId, status: 'VISIBLE' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(toReview);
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

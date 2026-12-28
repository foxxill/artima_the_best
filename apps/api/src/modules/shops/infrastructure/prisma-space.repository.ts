import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { isUniqueViolationOn } from '../../../shared/database/prisma-errors.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type {
  ShopBlock,
  ShopBlockContent,
  ShopBlockInput,
  ShopBlockRevision,
  ShopRevisionKind,
  ShopRevisionPayload,
  ShopRevisionStatus,
} from '../domain/space.js';
import {
  ShopSpaceRepository,
  type PendingRevisionInput,
  type RevisionDecisionInput,
} from '../domain/space.repository.js';

interface BlockRow {
  id: string;
  shopId: string;
  type: string;
  position: number;
  title: string | null;
  body: string | null;
  mediaIds: string[];
  content: Prisma.JsonValue | null;
  isPublished: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface RevisionRow {
  id: string;
  shopId: string;
  blockId: string | null;
  kind: string;
  payload: Prisma.JsonValue;
  status: string;
  reason: string | null;
  reviewedByUserId: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Блоки Brand Space и правки на модерацию (этап 4.4): схема `shops`. */
@Injectable()
export class PrismaShopSpaceRepository extends ShopSpaceRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listBlocks(shopId: string): Promise<ShopBlock[]> {
    const rows = await this.prisma.shopBlock.findMany({
      where: { shopId },
      orderBy: [{ position: 'asc' }, { type: 'asc' }],
    });
    return rows.map(toBlock);
  }

  async listPublishedBlocks(shopId: string): Promise<ShopBlock[]> {
    const rows = await this.prisma.shopBlock.findMany({
      where: { shopId, isPublished: true },
      orderBy: [{ position: 'asc' }, { type: 'asc' }],
    });
    return rows.map(toBlock);
  }

  async replaceBlocks(shopId: string, blocks: readonly ShopBlockInput[]): Promise<ShopBlock[]> {
    return this.prisma.$transaction(async (tx) => {
      const types = blocks.map((block) => block.type);
      await tx.shopBlock.deleteMany({
        where: { shopId, type: { notIn: types } },
      });
      for (const [index, block] of blocks.entries()) {
        const content = toJsonInput(block.content);
        await tx.shopBlock.upsert({
          where: { shopId_type: { shopId, type: block.type } },
          create: {
            shopId,
            type: block.type,
            position: index,
            title: block.title,
            body: block.body,
            mediaIds: [...block.mediaIds],
            content,
            isPublished: false,
          },
          update: {
            position: index,
            title: block.title,
            body: block.body,
            mediaIds: [...block.mediaIds],
            content,
          },
        });
      }
      const rows = await tx.shopBlock.findMany({
        where: { shopId },
        orderBy: [{ position: 'asc' }, { type: 'asc' }],
      });
      return rows.map(toBlock);
    });
  }

  async publishBlocks(shopId: string): Promise<ShopBlock[]> {
    await this.prisma.shopBlock.updateMany({
      where: { shopId },
      data: { isPublished: true },
    });
    return this.listBlocks(shopId);
  }

  async listBlockMediaIds(shopId: string): Promise<string[]> {
    const rows = await this.prisma.shopBlock.findMany({
      where: { shopId },
      select: { mediaIds: true },
    });
    return [...new Set(rows.flatMap((row) => row.mediaIds))];
  }

  async listRevisions(shopId: string, status?: ShopRevisionStatus): Promise<ShopBlockRevision[]> {
    const rows = await this.prisma.shopBlockRevision.findMany({
      where: { shopId, ...(status ? { status } : {}) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(toRevision);
  }

  async findRevision(shopId: string, revisionId: string): Promise<ShopBlockRevision | null> {
    const row = await this.prisma.shopBlockRevision.findFirst({
      where: { id: revisionId, shopId },
    });
    return row ? toRevision(row) : null;
  }

  async upsertPendingRevision(input: PendingRevisionInput): Promise<ShopBlockRevision> {
    const payload = input.payload as unknown as Prisma.InputJsonValue;
    const existing = await this.prisma.shopBlockRevision.findFirst({
      where: { shopId: input.shopId, kind: input.kind, status: 'PENDING' },
    });
    if (existing) {
      const row = await this.prisma.shopBlockRevision.update({
        where: { id: existing.id },
        data: { blockId: input.blockId, payload },
      });
      return toRevision(row);
    }
    try {
      const row = await this.prisma.shopBlockRevision.create({
        data: {
          shopId: input.shopId,
          blockId: input.blockId,
          kind: input.kind,
          payload,
        },
      });
      return toRevision(row);
    } catch (error) {
      // Гонка двух сохранений: частичный уникальный индекс пропускает одну PENDING-правку.
      if (!isUniqueViolationOn(error, 'ShopBlockRevision_pending_uq')) {
        throw error;
      }
      const raced = await this.prisma.shopBlockRevision.findFirst({
        where: { shopId: input.shopId, kind: input.kind, status: 'PENDING' },
      });
      if (!raced) {
        throw error;
      }
      const row = await this.prisma.shopBlockRevision.update({
        where: { id: raced.id },
        data: { blockId: input.blockId, payload },
      });
      return toRevision(row);
    }
  }

  async decideRevision(
    revisionId: string,
    input: RevisionDecisionInput,
  ): Promise<ShopBlockRevision> {
    const result = await this.prisma.shopBlockRevision.updateMany({
      where: { id: revisionId, status: 'PENDING' },
      data: {
        status: input.status,
        reason: input.reason,
        reviewedByUserId: input.reviewedByUserId,
        reviewedAt: input.reviewedAt,
      },
    });
    if (result.count === 0) {
      throw DomainError.precondition('INVALID_STATUS_TRANSITION', 'Правка уже рассмотрена', {
        revisionId,
      });
    }
    const row = await this.prisma.shopBlockRevision.findUnique({ where: { id: revisionId } });
    if (!row) {
      throw DomainError.notFound('SPACE_REVISION_NOT_FOUND', 'Правка не найдена');
    }
    return toRevision(row);
  }
}

/** `null` очищает JSON-поле: Prisma различает «не менять» и «записать NULL». */
function toJsonInput(
  content: ShopBlockContent | null,
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return content === null ? Prisma.DbNull : (content as unknown as Prisma.InputJsonValue);
}

function toBlock(row: BlockRow): ShopBlock {
  return {
    id: row.id,
    shopId: row.shopId,
    type: row.type as ShopBlock['type'],
    position: row.position,
    title: row.title,
    body: row.body,
    mediaIds: row.mediaIds ?? [],
    content: asContent(row.content),
    isPublished: row.isPublished,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function asContent(value: Prisma.JsonValue | null): ShopBlockContent | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as unknown as ShopBlockContent)
    : null;
}

function toRevision(row: RevisionRow): ShopBlockRevision {
  return {
    id: row.id,
    shopId: row.shopId,
    blockId: row.blockId,
    kind: row.kind as ShopRevisionKind,
    payload: asPayload(row.payload),
    status: row.status as ShopRevisionStatus,
    reason: row.reason,
    reviewedByUserId: row.reviewedByUserId,
    reviewedAt: row.reviewedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function asPayload(value: Prisma.JsonValue): ShopRevisionPayload {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as unknown as ShopRevisionPayload)
    : {};
}

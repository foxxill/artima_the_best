import { Injectable } from '@nestjs/common';
import { isUniqueViolationOn } from '../../../shared/database/prisma-errors.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type {
  CollectionItemLink,
  CollectionStatus,
  CollectionWithItems,
  CreateCollectionData,
  UpdateCollectionData,
} from '../domain/collection.entity.js';
import { CollectionRepository } from '../domain/collection.repository.js';

interface CollectionItemRow {
  productId: string;
  position: number;
}

interface CollectionRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  status: string;
  isSponsored: boolean;
  position: number;
  publishedAt: Date | null;
  curatorName: string | null;
  createdByUserId: string;
  createdAt: Date;
  updatedAt: Date;
  items: CollectionItemRow[];
}

const ITEMS_INCLUDE = { items: { orderBy: { position: 'asc' as const } } };

@Injectable()
export class PrismaCollectionRepository extends CollectionRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listPublished(): Promise<CollectionWithItems[]> {
    const rows = await this.prisma.collection.findMany({
      where: { status: 'PUBLISHED' },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      include: ITEMS_INCLUDE,
    });
    return rows.map(toCollection);
  }

  async findPublishedBySlug(slug: string): Promise<CollectionWithItems | null> {
    const row = await this.prisma.collection.findFirst({
      where: { slug, status: 'PUBLISHED' },
      include: ITEMS_INCLUDE,
    });
    return row ? toCollection(row) : null;
  }

  async findPublishedByProduct(productId: string): Promise<CollectionWithItems | null> {
    const row = await this.prisma.collection.findFirst({
      where: { status: 'PUBLISHED', items: { some: { productId } } },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      include: ITEMS_INCLUDE,
    });
    return row ? toCollection(row) : null;
  }

  async listAll(): Promise<CollectionWithItems[]> {
    const rows = await this.prisma.collection.findMany({
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      include: ITEMS_INCLUDE,
    });
    return rows.map(toCollection);
  }

  async findById(id: string): Promise<CollectionWithItems | null> {
    const row = await this.prisma.collection.findUnique({
      where: { id },
      include: ITEMS_INCLUDE,
    });
    return row ? toCollection(row) : null;
  }

  async existsBySlug(slug: string): Promise<boolean> {
    const count = await this.prisma.collection.count({ where: { slug } });
    return count > 0;
  }

  async create(data: CreateCollectionData): Promise<CollectionWithItems> {
    try {
      const row = await this.prisma.collection.create({
        data: {
          slug: data.slug,
          title: data.title,
          description: data.description,
          isSponsored: data.isSponsored,
          position: data.position,
          curatorName: data.curatorName,
          createdByUserId: data.createdByUserId,
        },
        include: ITEMS_INCLUDE,
      });
      return toCollection(row);
    } catch (error) {
      if (isUniqueViolationOn(error, 'slug')) {
        throw DomainError.conflict('COLLECTION_SLUG_TAKEN', 'Адрес подборки уже занят');
      }
      throw error;
    }
  }

  async update(id: string, data: UpdateCollectionData): Promise<CollectionWithItems | null> {
    try {
      const row = await this.prisma.collection.update({
        where: { id },
        data: {
          ...(data.title !== undefined ? { title: data.title } : {}),
          ...(data.description !== undefined ? { description: data.description } : {}),
          ...(data.isSponsored !== undefined ? { isSponsored: data.isSponsored } : {}),
          ...(data.position !== undefined ? { position: data.position } : {}),
          ...(data.curatorName !== undefined ? { curatorName: data.curatorName } : {}),
        },
        include: ITEMS_INCLUDE,
      });
      return toCollection(row);
    } catch (error) {
      if (isRecordNotFound(error)) {
        return null;
      }
      throw error;
    }
  }

  replaceItems(id: string, productIds: readonly string[]): Promise<CollectionWithItems | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.collection.findUnique({ where: { id }, select: { id: true } });
      if (!existing) {
        return null;
      }

      await tx.collectionItem.deleteMany({ where: { collectionId: id } });
      if (productIds.length > 0) {
        await tx.collectionItem.createMany({
          data: productIds.map((productId, index) => ({
            collectionId: id,
            productId,
            position: index,
          })),
        });
      }

      const row = await tx.collection.findUnique({ where: { id }, include: ITEMS_INCLUDE });
      return row ? toCollection(row) : null;
    });
  }

  async setStatus(
    id: string,
    status: CollectionStatus,
    publishedAt: Date | null,
  ): Promise<CollectionWithItems | null> {
    try {
      const row = await this.prisma.collection.update({
        where: { id },
        data: { status, publishedAt },
        include: ITEMS_INCLUDE,
      });
      return toCollection(row);
    } catch (error) {
      if (isRecordNotFound(error)) {
        return null;
      }
      throw error;
    }
  }
}

function toCollection(row: CollectionRow): CollectionWithItems {
  const items: CollectionItemLink[] = row.items.map((item) => ({
    productId: item.productId,
    position: item.position,
  }));
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    status: row.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT',
    isSponsored: row.isSponsored,
    position: row.position,
    publishedAt: row.publishedAt,
    curatorName: row.curatorName,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    items,
  };
}

/** Prisma `P2025`: запись для `update` не найдена. */
function isRecordNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'P2025'
  );
}
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type { UserCollectionRow } from '../domain/user-collection.entity.js';
import { UserCollectionRepository } from '../domain/user-collection.repository.js';

/** Состав всегда читается в порядке коллекции. */
const ITEMS_INCLUDE = {
  items: {
    orderBy: [{ position: 'asc' as const }, { productId: 'asc' as const }],
    select: { productId: true, position: true },
  },
};

@Injectable()
export class PrismaUserCollectionRepository extends UserCollectionRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listByUser(userId: string): Promise<UserCollectionRow[]> {
    const rows = await this.prisma.userCollection.findMany({
      where: { userId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      include: ITEMS_INCLUDE,
    });
    return rows.map(toRow);
  }

  async findById(userId: string, id: string): Promise<UserCollectionRow | null> {
    const row = await this.prisma.userCollection.findFirst({
      where: { id, userId },
      include: ITEMS_INCLUDE,
    });
    return row ? toRow(row) : null;
  }

  countByUser(userId: string): Promise<number> {
    return this.prisma.userCollection.count({ where: { userId } });
  }

  async create(
    userId: string,
    data: { readonly title: string; readonly description: string | null },
  ): Promise<UserCollectionRow> {
    const row = await this.prisma.userCollection.create({
      data: { userId, title: data.title, description: data.description },
      include: ITEMS_INCLUDE,
    });
    return toRow(row);
  }

  async update(
    userId: string,
    id: string,
    patch: { readonly title?: string; readonly description?: string | null },
  ): Promise<UserCollectionRow | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.userCollection.findFirst({
        where: { id, userId },
        select: { id: true },
      });
      if (!existing) {
        return null;
      }
      // `undefined` Prisma трактует как «не менять», `null` — как «очистить».
      const row = await tx.userCollection.update({
        where: { id },
        data: { title: patch.title, description: patch.description },
        include: ITEMS_INCLUDE,
      });
      return toRow(row);
    });
  }

  async remove(userId: string, id: string): Promise<boolean> {
    // Товары уходят каскадом (`onDelete: Cascade` в схеме).
    const result = await this.prisma.userCollection.deleteMany({ where: { id, userId } });
    return result.count > 0;
  }

  async replaceItems(
    userId: string,
    id: string,
    productIds: readonly string[],
  ): Promise<UserCollectionRow | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.userCollection.findFirst({
        where: { id, userId },
        select: { id: true },
      });
      if (!existing) {
        return null;
      }
      await tx.userCollectionItem.deleteMany({ where: { collectionId: id } });
      if (productIds.length > 0) {
        await tx.userCollectionItem.createMany({
          data: productIds.map((productId, index) => ({
            collectionId: id,
            productId,
            position: index,
          })),
        });
      }
      // Состав меняется без UPDATE самой подборки: `updatedAt` двигаем явно,
      // иначе коллекция не поднимется в списке `updatedAt DESC`.
      const row = await tx.userCollection.update({
        where: { id },
        data: { updatedAt: new Date() },
        include: ITEMS_INCLUDE,
      });
      return toRow(row);
    });
  }

  async addItem(userId: string, id: string, productId: string): Promise<UserCollectionRow | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.userCollection.findFirst({
        where: { id, userId },
        select: { id: true },
      });
      if (!existing) {
        return null;
      }

      const current = await tx.userCollectionItem.findUnique({
        where: { collectionId_productId: { collectionId: id, productId } },
        select: { productId: true },
      });
      if (!current) {
        // Повтор для уже добавленного товара ничего не меняет — `PUT` идемпотентен.
        const last = await tx.userCollectionItem.findFirst({
          where: { collectionId: id },
          orderBy: { position: 'desc' },
          select: { position: true },
        });
        await tx.userCollectionItem.create({
          data: { collectionId: id, productId, position: (last?.position ?? -1) + 1 },
        });
        await tx.userCollection.update({ where: { id }, data: { updatedAt: new Date() } });
      }

      const row = await tx.userCollection.findFirst({
        where: { id, userId },
        include: ITEMS_INCLUDE,
      });
      return row ? toRow(row) : null;
    });
  }

  async removeItem(
    userId: string,
    id: string,
    productId: string,
  ): Promise<UserCollectionRow | null> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.userCollection.findFirst({
        where: { id, userId },
        select: { id: true },
      });
      if (!existing) {
        return null;
      }

      const removed = await tx.userCollectionItem.deleteMany({
        where: { collectionId: id, productId },
      });
      if (removed.count > 0) {
        await tx.userCollection.update({ where: { id }, data: { updatedAt: new Date() } });
      }

      const row = await tx.userCollection.findFirst({
        where: { id, userId },
        include: ITEMS_INCLUDE,
      });
      return row ? toRow(row) : null;
    });
  }
}

interface UserCollectionRowShape {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  createdAt: Date;
  updatedAt: Date;
  items: { productId: string; position: number }[];
}

function toRow(row: UserCollectionRowShape): UserCollectionRow {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    description: row.description,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    items: row.items.map((item) => ({ productId: item.productId, position: item.position })),
  };
}


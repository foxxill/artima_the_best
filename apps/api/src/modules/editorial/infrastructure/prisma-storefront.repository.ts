import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type {
  CreateStorefrontSlotData,
  StorefrontPlace,
  StorefrontSlot,
  StorefrontSlotSource,
  StorefrontSlotTarget,
} from '../domain/storefront.entity.js';
import { StorefrontRepository } from '../domain/storefront.repository.js';

interface StorefrontSlotRow {
  id: string;
  place: string;
  categorySlug: string | null;
  position: number;
  source: string;
  targetType: string;
  targetId: string;
  title: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  createdByUserId: string;
  createdAt: Date;
  updatedAt: Date;
}

const SOURCES: readonly StorefrontSlotSource[] = ['EDITORIAL', 'PROMO', 'AUTO'];
const TARGETS: readonly StorefrontSlotTarget[] = ['COLLECTION', 'PRODUCT', 'BRAND', 'CATEGORY'];

@Injectable()
export class PrismaStorefrontRepository extends StorefrontRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listByPlace(
    place: StorefrontPlace,
    categorySlug: string | null,
  ): Promise<StorefrontSlot[]> {
    const rows = await this.prisma.storefrontSlot.findMany({
      where: { place, categorySlug },
      orderBy: { position: 'asc' },
    });
    return rows.map(toSlot);
  }

  replacePlace(
    place: StorefrontPlace,
    categorySlug: string | null,
    slots: readonly CreateStorefrontSlotData[],
  ): Promise<StorefrontSlot[]> {
    return this.prisma.$transaction(async (tx) => {
      await tx.storefrontSlot.deleteMany({ where: { place, categorySlug } });
      if (slots.length > 0) {
        await tx.storefrontSlot.createMany({
          data: slots.map((slot) => ({
            place: slot.place,
            categorySlug: slot.categorySlug,
            position: slot.position,
            source: slot.source,
            targetType: slot.targetType,
            targetId: slot.targetId,
            title: slot.title,
            startsAt: slot.startsAt,
            endsAt: slot.endsAt,
            createdByUserId: slot.createdByUserId,
          })),
        });
      }
      const rows = await tx.storefrontSlot.findMany({
        where: { place, categorySlug },
        orderBy: { position: 'asc' },
      });
      return rows.map(toSlot);
    });
  }
}

function toSlot(row: StorefrontSlotRow): StorefrontSlot {
  return {
    id: row.id,
    place: row.place === 'CATEGORY' ? 'CATEGORY' : 'HOME',
    categorySlug: row.categorySlug,
    position: row.position,
    source: SOURCES.includes(row.source as StorefrontSlotSource)
      ? (row.source as StorefrontSlotSource)
      : 'EDITORIAL',
    targetType: TARGETS.includes(row.targetType as StorefrontSlotTarget)
      ? (row.targetType as StorefrontSlotTarget)
      : 'PRODUCT',
    targetId: row.targetId,
    title: row.title,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

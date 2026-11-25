import { Injectable } from '@nestjs/common';
import { isUniqueViolationOn, uniqueViolationTargets } from '../../../shared/database/prisma-errors.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { CreateShopData, Shop, ShopStatus, UpdateShopPatch } from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';

interface ShopRow {
  id: string;
  ownerUserId: string;
  slug: string;
  name: string;
  description: string | null;
  city: string | null;
  logoUrl: string | null;
  contactPhone: string | null;
  pickupAddress: string | null;
  status: string;
  isHidden: boolean;
  shippingPriceMinor: number;
  pickupAvailable: boolean;
  createdAt: Date;
  updatedAt: Date;
}

@Injectable()
export class PrismaShopRepository extends ShopRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findBySlug(slug: string): Promise<Shop | null> {
    const row = await this.prisma.shop.findUnique({ where: { slug } });
    return row ? toShop(row) : null;
  }

  async findByOwnerId(ownerUserId: string): Promise<Shop | null> {
    const row = await this.prisma.shop.findUnique({ where: { ownerUserId } });
    return row ? toShop(row) : null;
  }

  async findByIds(ids: readonly string[]): Promise<Shop[]> {
    if (ids.length === 0) {
      return [];
    }
    const rows = await this.prisma.shop.findMany({ where: { id: { in: [...ids] } } });
    return rows.map(toShop);
  }

  async findActiveIds(): Promise<string[]> {
    const rows = await this.prisma.shop.findMany({
      where: { status: 'ACTIVE', isHidden: false },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async create(data: CreateShopData): Promise<Shop> {
    try {
      const row = await this.prisma.shop.create({ data: { ...data } });
      return toShop(row);
    } catch (error) {
      const targets = uniqueViolationTargets(error);
      if (targets) {
        // Одна мастерская на владельца (`ownerUserId @unique`) и уникальный slug.
        if (isUniqueViolationOn(error, 'ownerUserId')) {
          throw DomainError.conflict('SHOP_ALREADY_EXISTS', 'Мастерская уже создана');
        }
        throw DomainError.conflict('SLUG_TAKEN', 'Этот адрес мастерской уже занят');
      }
      throw error;
    }
  }

  async update(id: string, patch: UpdateShopPatch): Promise<Shop | null> {
    const existing = await this.prisma.shop.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      return null;
    }

    // `undefined` Prisma трактует как «не менять», `null` — как «очистить».
    const row = await this.prisma.shop.update({
      where: { id },
      data: {
        name: patch.name,
        description: patch.description,
        city: patch.city,
        logoUrl: patch.logoUrl,
        contactPhone: patch.contactPhone,
        pickupAddress: patch.pickupAddress,
        shippingPriceMinor: patch.shippingPriceMinor,
        pickupAvailable: patch.pickupAvailable,
      },
    });
    return toShop(row);
  }
}

function toShop(row: ShopRow): Shop {
  return {
    id: row.id,
    ownerUserId: row.ownerUserId,
    slug: row.slug,
    name: row.name,
    description: row.description,
    city: row.city,
    logoUrl: row.logoUrl,
    contactPhone: row.contactPhone,
    pickupAddress: row.pickupAddress,
    status: row.status as ShopStatus,
    isHidden: row.isHidden,
    shippingPriceMinor: row.shippingPriceMinor,
    pickupAvailable: row.pickupAvailable,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

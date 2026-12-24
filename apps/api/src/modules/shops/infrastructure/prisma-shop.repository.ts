import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { isUniqueViolationOn, uniqueViolationTargets } from '../../../shared/database/prisma-errors.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type {
  BrandApplication,
  CreateShopData,
  SaveBrandApplicationData,
  Shop,
  ShopModerationEvent,
  ShopModerationTransitionInput,
  ShopStatus,
  ShopWithApplication,
  UpdateShopPatch,
} from '../domain/shop.entity.js';
import { ShopRepository } from '../domain/shop.repository.js';

interface ShopRow {
  id: string;
  ownerUserId: string;
  slug: string;
  name: string;
  description: string | null;
  story: string | null;
  specialization: string | null;
  productionInfo: string | null;
  productionTerms: string | null;
  websiteUrl: string | null;
  coverUrl: string | null;
  logoMediaId: string | null;
  coverMediaId: string | null;
  socialLinks: string[];
  city: string | null;
  logoUrl: string | null;
  contactPhone: string | null;
  pickupAddress: string | null;
  returnPolicy: string | null;
  status: string;
  isHidden: boolean;
  shippingPriceMinor: number;
  pickupAvailable: boolean;
  createdAt: Date;
  updatedAt: Date;
}

interface ApplicationRow {
  shopId: string;
  legalName: string;
  inn: string;
  contactPerson: string;
  contactEmail: string;
  portfolioUrls: string[];
  productionDescription: string;
  rightsConfirmedAt: Date;
  reviewMessage: string | null;
  submittedAt: Date;
  updatedAt: Date;
}

interface ModerationEventRow {
  id: string;
  shopId: string;
  fromStatus: string;
  toStatus: string;
  action: string;
  internalReason: string | null;
  publicMessage: string | null;
  actorUserId: string;
  createdAt: Date;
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

  async findAllIds(): Promise<string[]> {
    const rows = await this.prisma.shop.findMany({ select: { id: true } });
    return rows.map((row) => row.id);
  }

  async findPublic(): Promise<Shop[]> {
    const rows = await this.prisma.shop.findMany({
      where: { status: 'ACTIVE', isHidden: false },
      orderBy: { name: 'asc' },
    });
    return rows.map(toShop);
  }

  async create(data: CreateShopData): Promise<Shop> {
    try {
      const row = await this.prisma.shop.create({
        data: { ...data, socialLinks: [...data.socialLinks] },
      });
      return toShop(row);
    } catch (error) {
      const targets = uniqueViolationTargets(error);
      if (targets) {
        // Один бренд на владельца (`ownerUserId @unique`) и уникальный slug.
        if (isUniqueViolationOn(error, 'ownerUserId')) {
          throw DomainError.conflict('SHOP_ALREADY_EXISTS', 'Бренд уже создан');
        }
        throw DomainError.conflict('SLUG_TAKEN', 'Этот адрес бренда уже занят');
      }
      throw error;
    }
  }

  async update(id: string, patch: UpdateShopPatch, tx?: DbTransaction): Promise<Shop | null> {
    const db = tx ? asTransaction(tx) : this.prisma;
    const existing = await db.shop.findUnique({ where: { id }, select: { id: true } });
    if (!existing) {
      return null;
    }

    // `undefined` Prisma трактует как «не менять», `null` — как «очистить».
    const row = await db.shop.update({
      where: { id },
      data: {
        name: patch.name,
        description: patch.description,
        story: patch.story,
        specialization: patch.specialization,
        productionInfo: patch.productionInfo,
        productionTerms: patch.productionTerms,
        websiteUrl: patch.websiteUrl,
        coverUrl: patch.coverUrl,
        logoMediaId: patch.logoMediaId,
        coverMediaId: patch.coverMediaId,
        socialLinks: patch.socialLinks ? [...patch.socialLinks] : undefined,
        city: patch.city,
        logoUrl: patch.logoUrl,
        contactPhone: patch.contactPhone,
        pickupAddress: patch.pickupAddress,
        returnPolicy: patch.returnPolicy,
        shippingPriceMinor: patch.shippingPriceMinor,
        pickupAvailable: patch.pickupAvailable,
      },
    });
    return toShop(row);
  }

  async getApplication(shopId: string, tx?: DbTransaction): Promise<BrandApplication | null> {
    const db = tx ? asTransaction(tx) : this.prisma;
    const row = await db.brandApplication.findUnique({ where: { shopId } });
    return row ? toApplication(row) : null;
  }

  async submitApplication(
    data: SaveBrandApplicationData,
    tx?: DbTransaction,
  ): Promise<BrandApplication> {
    const db = tx ? asTransaction(tx) : this.prisma;
    const fields = {
      legalName: data.legalName,
      inn: data.inn,
      contactPerson: data.contactPerson,
      contactEmail: data.contactEmail,
      portfolioUrls: [...data.portfolioUrls],
      productionDescription: data.productionDescription,
      rightsConfirmedAt: data.rightsConfirmedAt,
      reviewMessage: data.reviewMessage,
      submittedAt: data.submittedAt,
    };
    const row = await db.brandApplication.upsert({
      where: { shopId: data.shopId },
      create: { shopId: data.shopId, ...fields },
      update: fields,
    });
    return toApplication(row);
  }

  async listByStatus(status: ShopStatus): Promise<ShopWithApplication[]> {
    const rows = await this.prisma.shop.findMany({
      where: { status },
      include: { application: true },
      orderBy: { updatedAt: 'asc' },
    });
    return rows.map((row) => ({
      shop: toShop(row),
      application: row.application ? toApplication(row.application) : null,
    }));
  }

  async transition(input: ShopModerationTransitionInput, tx?: DbTransaction): Promise<void> {
    const write = async (db: Prisma.TransactionClient): Promise<void> => {
      const result = await db.shop.updateMany({
        where: { id: input.shopId, status: input.from },
        data: { status: input.to },
      });
      if (result.count === 0) {
        throw DomainError.precondition(
          'INVALID_STATUS_TRANSITION',
          'Статус бренда уже изменился',
          { shopId: input.shopId, from: input.from },
        );
      }

      await db.shopModerationEvent.create({
        data: {
          shopId: input.shopId,
          fromStatus: input.from,
          toStatus: input.to,
          action: input.action,
          internalReason: input.internalReason,
          publicMessage: input.publicMessage,
          actorUserId: input.actorUserId,
        },
      });

      if (input.reviewMessage !== undefined) {
        // Заявки может не быть (старые одобренные магазины): текст тогда останется только в событии.
        await db.brandApplication.updateMany({
          where: { shopId: input.shopId },
          data: { reviewMessage: input.reviewMessage },
        });
      }
    };

    if (tx) {
      await write(asTransaction(tx));
      return;
    }
    await this.prisma.$transaction((inner) => write(inner));
  }

  async listModerationEvents(shopId: string): Promise<ShopModerationEvent[]> {
    const rows = await this.prisma.shopModerationEvent.findMany({
      where: { shopId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toModerationEvent);
  }
}

function asTransaction(tx: DbTransaction): Prisma.TransactionClient {
  return tx as unknown as Prisma.TransactionClient;
}

function toShop(row: ShopRow): Shop {
  return {
    id: row.id,
    ownerUserId: row.ownerUserId,
    slug: row.slug,
    name: row.name,
    description: row.description,
    story: row.story,
    specialization: row.specialization,
    productionInfo: row.productionInfo,
    productionTerms: row.productionTerms,
    websiteUrl: row.websiteUrl,
    coverUrl: row.coverUrl,
    logoMediaId: row.logoMediaId,
    coverMediaId: row.coverMediaId,
    socialLinks: row.socialLinks ?? [],
    city: row.city,
    logoUrl: row.logoUrl,
    contactPhone: row.contactPhone,
    pickupAddress: row.pickupAddress,
    returnPolicy: row.returnPolicy,
    status: row.status as ShopStatus,
    isHidden: row.isHidden,
    shippingPriceMinor: row.shippingPriceMinor,
    pickupAvailable: row.pickupAvailable,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toApplication(row: ApplicationRow): BrandApplication {
  return {
    shopId: row.shopId,
    legalName: row.legalName,
    inn: row.inn,
    contactPerson: row.contactPerson,
    contactEmail: row.contactEmail,
    portfolioUrls: row.portfolioUrls,
    productionDescription: row.productionDescription,
    rightsConfirmedAt: row.rightsConfirmedAt,
    reviewMessage: row.reviewMessage,
    submittedAt: row.submittedAt,
    updatedAt: row.updatedAt,
  };
}

function toModerationEvent(row: ModerationEventRow): ShopModerationEvent {
  return {
    id: row.id,
    shopId: row.shopId,
    fromStatus: row.fromStatus as ShopStatus,
    toStatus: row.toStatus as ShopStatus,
    action: row.action,
    internalReason: row.internalReason,
    publicMessage: row.publicMessage,
    actorUserId: row.actorUserId,
    createdAt: row.createdAt,
  };
}

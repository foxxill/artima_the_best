import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type {
  ShippingMethodKind,
  ShippingMethodRecord,
  ShippingProfileInput,
  ShippingProfileRecord,
  ShippingTariffKind,
  TaxRuleRecord,
} from '../domain/shipping.entity.js';
import { ShippingRepository } from '../domain/shipping.repository.js';

interface MethodRow {
  id: string;
  profileId: string;
  code: string;
  name: string;
  kind: ShippingMethodKind;
  tariffKind: ShippingTariffKind;
  tariffMinor: number;
  freeFromMinor: number | null;
  minDays: number;
  maxDays: number;
  zones: string[];
  isActive: boolean;
  position: number;
}

interface ProfileRow {
  id: string;
  shopId: string;
  handlingDays: number;
  freeFromMinor: number | null;
  minOrderMinor: number | null;
  isActive: boolean;
  methods: MethodRow[];
}

@Injectable()
export class PrismaShippingRepository extends ShippingRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findProfilesByShopIds(shopIds: readonly string[]): Promise<ShippingProfileRecord[]> {
    if (shopIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.shippingProfile.findMany({
      where: { shopId: { in: [...shopIds] }, isActive: true },
      include: { methods: { orderBy: { position: 'asc' } } },
    });
    return rows.map(toProfile);
  }

  async findProfileByShopId(shopId: string): Promise<ShippingProfileRecord | null> {
    const row = await this.prisma.shippingProfile.findUnique({
      where: { shopId },
      include: { methods: { orderBy: { position: 'asc' } } },
    });
    return row ? toProfile(row) : null;
  }

  async replaceProfile(
    shopId: string,
    input: ShippingProfileInput,
  ): Promise<ShippingProfileRecord> {
    const saved = await this.prisma.$transaction(async (tx) => {
      const profile = await tx.shippingProfile.upsert({
        where: { shopId },
        create: {
          shopId,
          handlingDays: input.handlingDays,
          freeFromMinor: input.freeFromMinor,
          minOrderMinor: input.minOrderMinor,
          isActive: input.isActive,
        },
        update: {
          handlingDays: input.handlingDays,
          freeFromMinor: input.freeFromMinor,
          minOrderMinor: input.minOrderMinor,
          isActive: input.isActive,
        },
      });

      const codes = input.methods.map((method) => method.code);
      await tx.shippingMethod.deleteMany({
        where: { profileId: profile.id, code: { notIn: codes } },
      });
      for (const [index, method] of input.methods.entries()) {
        await tx.shippingMethod.upsert({
          where: { profileId_code: { profileId: profile.id, code: method.code } },
          create: {
            profileId: profile.id,
            code: method.code,
            name: method.name,
            kind: method.kind,
            tariffKind: method.tariffKind,
            tariffMinor: method.tariffMinor,
            freeFromMinor: method.freeFromMinor,
            minDays: method.minDays,
            maxDays: method.maxDays,
            zones: [...method.zones],
            isActive: method.isActive,
            position: index,
          },
          update: {
            name: method.name,
            kind: method.kind,
            tariffKind: method.tariffKind,
            tariffMinor: method.tariffMinor,
            freeFromMinor: method.freeFromMinor,
            minDays: method.minDays,
            maxDays: method.maxDays,
            zones: [...method.zones],
            isActive: method.isActive,
            position: index,
          },
        });
      }

      return tx.shippingProfile.findUniqueOrThrow({
        where: { id: profile.id },
        include: { methods: { orderBy: { position: 'asc' } } },
      });
    });
    return toProfile(saved);
  }

  async findTaxRuleByRate(rateBps: number): Promise<TaxRuleRecord | null> {
    const row = await this.prisma.taxRule.findFirst({
      where: { rateBps, isActive: true },
      orderBy: { code: 'asc' },
    });
    return row ? toTaxRule(row) : null;
  }

  async listTaxRules(): Promise<TaxRuleRecord[]> {
    const rows = await this.prisma.taxRule.findMany({ orderBy: { code: 'asc' } });
    return rows.map(toTaxRule);
  }
}

function toProfile(row: ProfileRow): ShippingProfileRecord {
  return {
    id: row.id,
    shopId: row.shopId,
    handlingDays: row.handlingDays,
    freeFromMinor: row.freeFromMinor,
    minOrderMinor: row.minOrderMinor,
    isActive: row.isActive,
    methods: row.methods.map(toMethod),
  };
}

function toMethod(row: MethodRow): ShippingMethodRecord {
  return {
    id: row.id,
    profileId: row.profileId,
    code: row.code,
    name: row.name,
    kind: row.kind,
    tariffKind: row.tariffKind,
    tariffMinor: row.tariffMinor,
    freeFromMinor: row.freeFromMinor,
    minDays: row.minDays,
    maxDays: row.maxDays,
    zones: row.zones,
    isActive: row.isActive,
    position: row.position,
  };
}

function toTaxRule(row: {
  id: string;
  code: string;
  name: string;
  rateBps: number;
  isIncluded: boolean;
  isActive: boolean;
}): TaxRuleRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    rateBps: row.rateBps,
    isIncluded: row.isIncluded,
    isActive: row.isActive,
  };
}

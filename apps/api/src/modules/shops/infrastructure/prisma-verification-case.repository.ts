import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  parseVerificationDocuments,
  type SaveVerificationCaseInput,
  type VerificationCase,
  type VerificationStatus,
} from '../domain/verification.entity.js';
import { VerificationCaseRepository } from '../domain/verification.repository.js';

/** Проверка KYC/KYB бренда: `shops."VerificationCase"` (этап 3.3, `STF-04`). */
@Injectable()
export class PrismaVerificationCaseRepository extends VerificationCaseRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findByShop(shopId: string): Promise<VerificationCase | null> {
    const row = await this.prisma.verificationCase.findUnique({ where: { shopId } });
    return row ? toCase(row) : null;
  }

  async listVerifiedShopIds(shopIds: readonly string[]): Promise<string[]> {
    const unique = [...new Set(shopIds)];
    if (unique.length === 0) {
      return [];
    }
    const rows = await this.prisma.verificationCase.findMany({
      where: { shopId: { in: unique }, status: 'VERIFIED' },
      select: { shopId: true },
    });
    return rows.map((row) => row.shopId);
  }

  async save(input: SaveVerificationCaseInput): Promise<VerificationCase> {
    const data = {
      status: input.status,
      provider: input.provider,
      providerReference: input.providerReference,
      documents: input.documents as unknown as Prisma.InputJsonValue,
      startedAt: input.startedAt,
      reviewedAt: input.reviewedAt,
    };
    const row = await this.prisma.verificationCase.upsert({
      where: { shopId: input.shopId },
      create: { shopId: input.shopId, ...data },
      update: data,
    });
    return toCase(row);
  }
}

function toCase(row: {
  id: string;
  shopId: string;
  status: VerificationStatus;
  provider: string;
  providerReference: string | null;
  documents: Prisma.JsonValue;
  startedAt: Date;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): VerificationCase {
  return {
    id: row.id,
    shopId: row.shopId,
    status: row.status,
    provider: row.provider,
    providerReference: row.providerReference,
    documents: parseVerificationDocuments(row.documents),
    startedAt: row.startedAt,
    reviewedAt: row.reviewedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

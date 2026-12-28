import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { OnboardingChecklist } from '../domain/onboarding-checklist.entity.js';
import { OnboardingChecklistRepository } from '../domain/onboarding-checklist.repository.js';
import { parseOnboardingSteps, type OnboardingStep } from '../domain/onboarding-checklist.js';

/** Онбординг-чек-лист бренда: `shops."OnboardingChecklist"` (этап 3.2). */
@Injectable()
export class PrismaOnboardingChecklistRepository extends OnboardingChecklistRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findByShop(shopId: string): Promise<OnboardingChecklist | null> {
    const row = await this.prisma.onboardingChecklist.findUnique({ where: { shopId } });
    return row ? toChecklist(row) : null;
  }

  async createIfMissing(
    shopId: string,
    steps: readonly OnboardingStep[],
    tx?: DbTransaction,
  ): Promise<OnboardingChecklist> {
    const db = tx ? (tx as unknown as Prisma.TransactionClient) : this.prisma;
    const existing = await db.onboardingChecklist.findUnique({ where: { shopId } });
    if (existing) {
      return toChecklist(existing);
    }
    const row = await db.onboardingChecklist.create({
      data: { shopId, steps: steps as unknown as Prisma.InputJsonValue },
    });
    return toChecklist(row);
  }
}

function toChecklist(row: {
  id: string;
  shopId: string;
  steps: Prisma.JsonValue;
  createdAt: Date;
  updatedAt: Date;
}): OnboardingChecklist {
  return {
    id: row.id,
    shopId: row.shopId,
    steps: parseOnboardingSteps(row.steps),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

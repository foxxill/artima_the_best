import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  ModerationReasonRepository,
  type ModerationReason,
} from '../domain/moderation-reason.repository.js';

/** Словарь причин модерации: читается из `catalog."ModerationReason"` (этап 2.3). */
@Injectable()
export class PrismaModerationReasonRepository extends ModerationReasonRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listActive(): Promise<ModerationReason[]> {
    const rows = await this.prisma.moderationReason.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
    });
    return rows.map((row) => ({ code: row.code, label: row.label, field: row.field }));
  }
}

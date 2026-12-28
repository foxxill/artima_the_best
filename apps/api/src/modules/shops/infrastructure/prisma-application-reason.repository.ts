import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import {
  ApplicationReasonRepository,
  type ApplicationReason,
} from '../domain/application-reason.repository.js';

/** Словарь внутренних причин решения по заявке: `shops."ApplicationReason"` (этап 3.2). */
@Injectable()
export class PrismaApplicationReasonRepository extends ApplicationReasonRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listActive(): Promise<ApplicationReason[]> {
    const rows = await this.prisma.applicationReason.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
    });
    return rows.map(toReason);
  }

  async findByCode(code: string): Promise<ApplicationReason | null> {
    const row = await this.prisma.applicationReason.findUnique({ where: { code } });
    return row ? toReason(row) : null;
  }
}

function toReason(row: {
  id: string;
  code: string;
  label: string;
  action: string | null;
  isActive: boolean;
}): ApplicationReason {
  return {
    id: row.id,
    code: row.code,
    label: row.label,
    action: row.action,
    isActive: row.isActive,
  };
}

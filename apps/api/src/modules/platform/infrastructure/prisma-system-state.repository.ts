import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type {
  BannerLevel,
  BannerRecord,
  FeatureFlagView,
  FlagScope,
  MaintenanceWindowRecord,
} from '../domain/system-state.entity.js';
import {
  SystemStateRepository,
  type BannerInput,
  type FeatureFlagPatch,
  type MaintenanceInput,
} from '../domain/system-state.repository.js';

interface FlagRow {
  key: string;
  enabled: boolean;
  scope: string;
  version: number;
  comment: string | null;
  updatedAt: Date;
}

@Injectable()
export class PrismaSystemStateRepository extends SystemStateRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listFlags(): Promise<FeatureFlagView[]> {
    const rows = await this.prisma.featureFlag.findMany({ orderBy: { key: 'asc' } });
    return rows.map(toFlag);
  }

  async findFlag(key: string): Promise<FeatureFlagView | null> {
    const row = await this.prisma.featureFlag.findUnique({ where: { key } });
    return row ? toFlag(row) : null;
  }

  async updateFlag(key: string, patch: FeatureFlagPatch): Promise<FeatureFlagView | null> {
    const existing = await this.prisma.featureFlag.findUnique({
      where: { key },
      select: { key: true },
    });
    if (!existing) {
      return null;
    }
    const row = await this.prisma.featureFlag.update({
      where: { key },
      data: {
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        ...(patch.comment !== undefined ? { comment: patch.comment } : {}),
        // Версия нужна web-кэшу: без неё браузер не отличит старое значение от нового.
        version: { increment: 1 },
      },
    });
    return toFlag(row);
  }

  async findBanner(): Promise<BannerRecord | null> {
    const row = await this.prisma.systemBanner.findUnique({ where: { id: 'default' } });
    return row
      ? {
          text: row.text,
          level: row.level as BannerLevel,
          startsAt: row.startsAt,
          endsAt: row.endsAt,
          updatedAt: row.updatedAt,
        }
      : null;
  }

  async upsertBanner(input: BannerInput): Promise<BannerRecord> {
    const data = {
      text: input.text,
      level: input.level,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
    };
    const row = await this.prisma.systemBanner.upsert({
      where: { id: 'default' },
      create: { id: 'default', ...data },
      update: data,
    });
    return {
      text: row.text,
      level: row.level as BannerLevel,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      updatedAt: row.updatedAt,
    };
  }

  async deleteBanner(): Promise<boolean> {
    const result = await this.prisma.systemBanner.deleteMany({ where: { id: 'default' } });
    return result.count > 0;
  }

  async listUpcomingMaintenance(now: Date): Promise<MaintenanceWindowRecord[]> {
    const rows = await this.prisma.maintenanceWindow.findMany({
      where: { endsAt: { gt: now } },
      orderBy: { startsAt: 'asc' },
    });
    return rows.map(toMaintenance);
  }

  async createMaintenance(input: MaintenanceInput): Promise<MaintenanceWindowRecord> {
    const row = await this.prisma.maintenanceWindow.create({ data: input });
    return toMaintenance(row);
  }

  async deleteMaintenanceEndedBefore(before: Date): Promise<number> {
    const result = await this.prisma.maintenanceWindow.deleteMany({
      where: { endsAt: { lt: before } },
    });
    return result.count;
  }
}

function toFlag(row: FlagRow): FeatureFlagView {
  return {
    key: row.key,
    enabled: row.enabled,
    scope: row.scope as FlagScope,
    version: row.version,
    comment: row.comment,
    updatedAt: row.updatedAt,
  };
}

function toMaintenance(row: {
  id: string;
  startsAt: Date;
  endsAt: Date;
  message: string;
}): MaintenanceWindowRecord {
  return {
    id: row.id,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    message: row.message,
  };
}

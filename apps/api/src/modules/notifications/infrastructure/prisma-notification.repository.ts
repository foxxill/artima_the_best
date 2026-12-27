import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type {
  NotificationPreferencesPatch,
  NotificationSettingRecord,
} from '../domain/notification.entity.js';
import { NotificationRepository } from '../domain/notification.repository.js';

interface SettingRow {
  userId: string;
  newProduct: boolean;
  orderStatus: boolean;
  backInStock: boolean;
  newOrder: boolean;
  lastSeenAt: Date | null;
}

@Injectable()
export class PrismaNotificationRepository extends NotificationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findSetting(userId: string): Promise<NotificationSettingRecord | null> {
    const row = await this.prisma.notificationSetting.findUnique({ where: { userId } });
    return row ? toSetting(row) : null;
  }

  async markSeen(userId: string, seenAt: Date): Promise<void> {
    // Строка создаётся с дефолтными переключателями: `create` не передаёт их вовсе.
    await this.prisma.notificationSetting.upsert({
      where: { userId },
      create: { userId, lastSeenAt: seenAt },
      update: { lastSeenAt: seenAt },
    });
  }

  async updatePreferences(
    userId: string,
    patch: NotificationPreferencesPatch,
  ): Promise<NotificationSettingRecord> {
    const row = await this.prisma.notificationSetting.upsert({
      where: { userId },
      create: { userId, ...patch },
      update: patch,
    });
    return toSetting(row);
  }
}

function toSetting(row: SettingRow): NotificationSettingRecord {
  return {
    newProduct: row.newProduct,
    orderStatus: row.orderStatus,
    backInStock: row.backInStock,
    newOrder: row.newOrder,
    lastSeenAt: row.lastSeenAt,
  };
}

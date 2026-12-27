import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type {
  NotificationChannel,
  NotificationPreferenceEntry,
  NotificationPreferenceRecord,
} from '../domain/notification-event.entity.js';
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

  async listChannelPreferences(userId: string): Promise<NotificationPreferenceRecord[]> {
    const rows = await this.prisma.notificationPreference.findMany({
      where: { userId },
      orderBy: { type: 'asc' },
    });
    return rows.map((row) => ({
      type: row.type,
      channel: row.channel as NotificationChannel,
      enabled: row.enabled,
    }));
  }

  async setChannelPreference(
    userId: string,
    entry: NotificationPreferenceEntry,
    channel: 'EMAIL',
  ): Promise<void> {
    await this.prisma.notificationPreference.upsert({
      where: { userId_type_channel: { userId, type: entry.type, channel } },
      create: { userId, type: entry.type, channel, enabled: entry.enabled },
      update: { enabled: entry.enabled },
    });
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


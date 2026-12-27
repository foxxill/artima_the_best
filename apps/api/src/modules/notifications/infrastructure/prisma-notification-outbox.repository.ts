import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { ClaimedNotification } from '../domain/notification-outbox.entity.js';
import type {
  NotificationChannel,
  NotificationOutboxStatus,
} from '../domain/notification-event.entity.js';
import type { NotificationTemplateRecord } from '../domain/notification-template.entity.js';
import {
  NotificationOutboxRepository,
  type NotificationLogEntry,
  type NotificationOutboxRow,
} from '../domain/notification-outbox.repository.js';

/** Строка, как её возвращает `RETURNING`: `data` — JSON-объект, а не строка. */
interface ClaimedRow {
  id: string;
  templateCode: string;
  recipientEmail: string;
  data: unknown;
  attempts: number;
}

@Injectable()
export class PrismaNotificationOutboxRepository extends NotificationOutboxRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findActiveTemplate(
    code: string,
    channel: NotificationChannel,
  ): Promise<NotificationTemplateRecord | null> {
    const row = await this.prisma.notificationTemplate.findFirst({
      where: { code, channel, isActive: true },
      orderBy: { version: 'desc' },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      code: row.code,
      channel: row.channel as NotificationChannel,
      version: row.version,
      subject: row.subject,
      body: row.body,
      variables: row.variables,
      isActive: row.isActive,
    };
  }

  async enqueue(input: NotificationOutboxRow, tx?: DbTransaction): Promise<boolean> {
    const db = tx ? asTransaction(tx) : this.prisma;
    // `ON CONFLICT DO NOTHING` по уникальному `idempotencyKey`: повторная постановка
    // того же события не создаёт второе письмо (ADR-0010).
    const inserted = await db.$executeRaw`
      INSERT INTO "notifications"."NotificationOutbox"
        ("id", "idempotencyKey", "templateCode", "channel", "recipientUserId",
         "recipientEmail", "data", "status", "attempts", "runAfter", "createdAt", "updatedAt")
      VALUES
        (gen_random_uuid()::text, ${input.idempotencyKey}, ${input.templateCode},
         ${input.channel}::"notifications"."NotificationChannel", ${input.recipientUserId},
         ${input.recipientEmail}, ${JSON.stringify(input.data)}::jsonb,
         'PENDING'::"notifications"."NotificationOutboxStatus", 0, now(), now(), now())
      ON CONFLICT ("idempotencyKey") DO NOTHING
    `;
    return inserted > 0;
  }

  async claimPending(limit: number, leaseSeconds: number): Promise<ClaimedNotification[]> {
    const rows = await this.prisma.$queryRaw<ClaimedRow[]>`
      UPDATE "notifications"."NotificationOutbox"
         SET "attempts" = "attempts" + 1,
             "runAfter" = now() + (${leaseSeconds} * interval '1 second'),
             "updatedAt" = now()
       WHERE "id" IN (
         SELECT "id" FROM "notifications"."NotificationOutbox"
          WHERE "status" = 'PENDING'::"notifications"."NotificationOutboxStatus"
            AND "runAfter" <= now()
          ORDER BY "runAfter"
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
       )
      RETURNING "id", "templateCode", "recipientEmail", "data", "attempts"
    `;
    return rows.map((row) => ({
      id: row.id,
      templateCode: row.templateCode,
      recipientEmail: row.recipientEmail,
      data: toStringRecord(row.data),
      attempts: row.attempts,
    }));
  }

  async markSent(id: string, sentAt: Date): Promise<void> {
    await this.prisma.notificationOutbox.update({
      where: { id },
      data: { status: 'SENT', sentAt, lastError: null },
    });
  }

  async scheduleRetry(id: string, runAfter: Date, error: string): Promise<void> {
    await this.prisma.notificationOutbox.update({
      where: { id },
      data: { status: 'PENDING', runAfter, lastError: error.slice(0, 2000) },
    });
  }

  async markFailed(id: string, error: string): Promise<void> {
    await this.prisma.notificationOutbox.update({
      where: { id },
      data: { status: 'FAILED', lastError: error.slice(0, 2000) },
    });
  }

  async logDelivery(entry: NotificationLogEntry): Promise<void> {
    await this.prisma.notificationLog.create({
      data: {
        outboxId: entry.outboxId,
        channel: entry.channel,
        recipientEmail: entry.recipientEmail,
        provider: entry.provider,
        messageId: entry.messageId,
        status: entry.status,
        error: entry.error ? entry.error.slice(0, 2000) : null,
      },
    });
  }

  async findStatus(id: string): Promise<NotificationOutboxStatus | null> {
    const row = await this.prisma.notificationOutbox.findUnique({
      where: { id },
      select: { status: true },
    });
    return row ? (row.status as NotificationOutboxStatus) : null;
  }
}

/** JSON из БД: значения рендера — строки, остальное игнорируем при чтении. */
function toStringRecord(value: unknown): Record<string, string> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const record: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === 'string') {
      record[key] = item;
    }
  }
  return record;
}

function asTransaction(tx: DbTransaction): Prisma.TransactionClient {
  return tx as unknown as Prisma.TransactionClient;
}

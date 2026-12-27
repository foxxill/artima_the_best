import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type {
  ClaimedNotification,
} from './notification-outbox.entity.js';
import type {
  NotificationChannel,
  NotificationOutboxStatus,
} from './notification-event.entity.js';
import type { NotificationTemplateRecord } from './notification-template.entity.js';

/** Строка для вставки в outbox: собирается сервисом очереди, без доменных проверок. */
export interface NotificationOutboxRow {
  readonly idempotencyKey: string;
  readonly templateCode: string;
  readonly channel: NotificationChannel;
  readonly recipientUserId: string | null;
  readonly recipientEmail: string;
  readonly data: Readonly<Record<string, string>>;
}

/** Запись в журнал отправки: провайдер и его ответ, а не «доставлено». */
export interface NotificationLogEntry {
  readonly outboxId: string;
  readonly channel: NotificationChannel;
  readonly recipientEmail: string;
  readonly provider: string;
  readonly messageId: string | null;
  readonly status: 'SENT' | 'FAILED';
  readonly error: string | null;
}

/**
 * Порт outbox (этап 0.4, ADR-0010): шаблоны, очередь и журнал. Вызывается только
 * `notifications` — другие модули видят `NotificationQueue`.
 */
export abstract class NotificationOutboxRepository {
  /** Активная версия шаблона: самая новая из `isActive`; нет — `null`. */
  abstract findActiveTemplate(
    code: string,
    channel: NotificationChannel,
  ): Promise<NotificationTemplateRecord | null>;

  /** `INSERT ... ON CONFLICT DO NOTHING`: `false` — письмо уже стоит в очереди. */
  abstract enqueue(input: NotificationOutboxRow, tx?: DbTransaction): Promise<boolean>;

  /** Захват пачки `FOR UPDATE SKIP LOCKED`; `attempts` увеличивается здесь же. */
  abstract claimPending(limit: number, leaseSeconds: number): Promise<ClaimedNotification[]>;

  abstract markSent(id: string, sentAt: Date): Promise<void>;

  /** Ошибка транспорта: письмо остаётся `PENDING` до `runAfter`. */
  abstract scheduleRetry(id: string, runAfter: Date, error: string): Promise<void>;

  /** Лимит попыток исчерпан: терминальный `FAILED`, дальше только ручной разбор. */
  abstract markFailed(id: string, error: string): Promise<void>;

  abstract logDelivery(entry: NotificationLogEntry): Promise<void>;

  /** Состояние письма: нужно e2e и ручному разбору, воркеру не требуется. */
  abstract findStatus(id: string): Promise<NotificationOutboxStatus | null>;
}

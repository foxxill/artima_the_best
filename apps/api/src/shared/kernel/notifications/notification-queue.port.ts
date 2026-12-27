import type { DbTransaction } from '../persistence/transaction.js';

/**
 * Контракт постановки писем в outbox (этап 0.4, ADR-0010). Живёт в kernel, а не в модуле
 * `notifications`: порт нужен любому модулю-владельцу события, а импорт самого модуля дал
 * бы цикл (`notifications` читает `orders`, `catalog`, `community`).
 *
 * Реализация — `notifications.NotificationQueueService`; код типа проверяется реестром
 * типов, поэтому `eventType` здесь строка: коды событий — данные, а не enum схемы.
 */
export const AUTH_WELCOME_EVENT = 'auth.welcome';

/** Каналы, известные порт: письмо и лента (внутренняя лента пока пишется не через outbox). */
export type NotificationQueueChannel = 'EMAIL' | 'IN_APP';

export interface EnqueueNotificationInput {
  /** Код события = `code` шаблона: `auth.welcome`, позже `order.paid` и другие. */
  readonly eventType: string;
  /** Канал по умолчанию — `EMAIL`: лента строится на чтении (ADR-0004). */
  readonly channel?: NotificationQueueChannel;
  /** Получатель-пользователь: для аудита и ленты, FK нет (межмодульные ссылки — строки). */
  readonly recipientUserId?: string | null;
  readonly recipientEmail: string;
  /** Данные для рендера: только строки, ключи совпадают с `variables` шаблона. */
  readonly data: Readonly<Record<string, string>>;
  /** Уникальный ключ события: `auth.welcome:<userId>`, `order:<id>:paid` (ADR-0010). */
  readonly idempotencyKey: string;
}

/** Результат постановки: `queued = false` — такое письмо уже стоит в очереди. */
export interface EnqueueNotificationResult {
  readonly queued: boolean;
}

/**
 * Публичный порт уведомлений: владелец события ставит письмо в outbox **в своей
 * транзакции**, отправляет воркер после коммита. Прямые вызовы `MailSender` запрещены.
 * Маркетинговые типы отклоняются `MARKETING_CONSENT_REQUIRED` до появления согласий (`D-03`).
 */
export abstract class NotificationQueue {
  abstract enqueue(
    input: EnqueueNotificationInput,
    tx?: DbTransaction,
  ): Promise<EnqueueNotificationResult>;
}

import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import {
  NotificationQueue,
  type EnqueueNotificationInput,
  type EnqueueNotificationResult,
} from '../../../shared/kernel/notifications/notification-queue.port.js';
import {
  isMarketingEventType,
  isKnownEventType,
} from '../domain/notification-event.entity.js';
import { NotificationOutboxRepository } from '../domain/notification-outbox.repository.js';

/**
 * Постановка писем в outbox (этап 0.4, ADR-0010). Сервис проверяет только то, что
 * можно проверить до транзакции: тип события и получателя. Шаблон и переменные
 * разрешаются в воркере — иначе отсутствие шаблона ломало бы регистрацию.
 *
 * Маркетинговые типы пока недоступны: согласий нет (`D-03`), поэтому постановка
 * отклоняется, а не «тихо пропускается» — вызывающий код должен знать об отказе.
 */
@Injectable()
export class NotificationQueueService extends NotificationQueue {
  constructor(private readonly outbox: NotificationOutboxRepository) {
    super();
  }

  async enqueue(
    input: EnqueueNotificationInput,
    tx?: DbTransaction,
  ): Promise<EnqueueNotificationResult> {
    if (isMarketingEventType(input.eventType)) {
      throw DomainError.forbidden(
        'MARKETING_CONSENT_REQUIRED',
        'Маркетинговые письма отправляются только с согласием получателя (D-03)',
      );
    }
    if (!isKnownEventType(input.eventType)) {
      throw DomainError.validation(
        'VALIDATION_ERROR',
        `Неизвестный тип уведомления: ${input.eventType}`,
      );
    }
    if (!input.idempotencyKey.trim()) {
      throw DomainError.validation('VALIDATION_ERROR', 'idempotencyKey обязателен');
    }
    if (!input.recipientEmail.includes('@')) {
      throw DomainError.validation('INVALID_EMAIL', 'Некорректный email получателя');
    }

    const queued = await this.outbox.enqueue(
      {
        idempotencyKey: input.idempotencyKey,
        templateCode: input.eventType,
        channel: input.channel ?? 'EMAIL',
        recipientUserId: input.recipientUserId ?? null,
        recipientEmail: input.recipientEmail,
        data: input.data,
      },
      tx,
    );
    return { queued };
  }
}

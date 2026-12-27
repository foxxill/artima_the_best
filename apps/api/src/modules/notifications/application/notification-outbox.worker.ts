import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import {
  nextNotificationRunAfter,
  OUTBOX_LEASE_SECONDS,
  type ClaimedNotification,
} from '../domain/notification-outbox.entity.js';
import { NotificationOutboxRepository } from '../domain/notification-outbox.repository.js';
import { renderNotification } from '../domain/notification-template.entity.js';
import { MailSender } from '../domain/ports/mail-sender.port.js';

/** Интервал опроса: письма не срочные, минута задержки дешевле постоянных запросов. */
const POLL_INTERVAL_MS = 60_000;

/** Итог одного прохода: нужен тестам и логам, не бизнес-логике. */
export interface NotificationOutboxRunResult {
  readonly claimed: number;
  readonly sent: number;
  readonly retried: number;
  readonly failed: number;
}

type Outcome = 'sent' | 'retried' | 'failed';

/**
 * Воркер outbox (этап 0.4, ADR-0010): берёт пачку `FOR UPDATE SKIP LOCKED`, рендерит
 * шаблон и отдаёт письмо в `MailSender`. Транспортные ошибки повторяются с
 * экспоненциальной задержкой, после `NOTIFICATION_MAX_ATTEMPTS` — терминальный `FAILED`
 * и запись `NotificationLog`. Ошибка одной строки не останавливает пачку.
 *
 * `webUrl` подставляется из конфига: шаблоны хранят относительный путь, поэтому смена
 * домена витрины не требует правки шаблонов (`D-07`).
 */
@Injectable()
export class NotificationOutboxWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationOutboxWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private stopped = false;

  constructor(
    private readonly outbox: NotificationOutboxRepository,
    private readonly mail: MailSender,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    if (!this.config.NOTIFICATION_WORKER_ENABLED) {
      this.logger.log('воркер писем выключен: NOTIFICATION_WORKER_ENABLED=false');
      return;
    }
    this.logger.log(
      `воркер писем запущен: транспорт ${this.config.MAIL_TRANSPORT}, пачка ${this.config.NOTIFICATION_BATCH_SIZE}`,
    );
    this.schedule();
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /** Один проход: его же дергают тесты, чтобы не ждать таймер. */
  async runOnce(): Promise<NotificationOutboxRunResult> {
    if (this.running) {
      return { claimed: 0, sent: 0, retried: 0, failed: 0 };
    }
    this.running = true;
    try {
      const batch = await this.outbox.claimPending(
        this.config.NOTIFICATION_BATCH_SIZE,
        OUTBOX_LEASE_SECONDS,
      );
      const counts = { sent: 0, retried: 0, failed: 0 };
      for (const item of batch) {
        const outcome = await this.process(item);
        counts[outcome] += 1;
      }
      return { claimed: batch.length, ...counts };
    } finally {
      this.running = false;
    }
  }

  private schedule(): void {
    if (this.stopped) {
      return;
    }
    this.timer = setTimeout(() => {
      void this.runOnce()
        .catch((error: unknown) => this.logger.error(`цикл воркера писем: ${describe(error)}`))
        .finally(() => this.schedule());
    }, POLL_INTERVAL_MS);
    // Не держим процесс живым только из-за таймера: в тестах и CLI это важно.
    this.timer.unref();
  }

  private async process(item: ClaimedNotification): Promise<Outcome> {
    const template = await this.outbox.findActiveTemplate(item.templateCode, 'EMAIL');
    if (!template) {
      // Ретраи без шаблона бессмысленны: текст письма взять негде.
      return this.failPermanently(item, `TEMPLATE_NOT_FOUND: ${item.templateCode}`);
    }

    let rendered: { subject: string; text: string };
    try {
      rendered = renderNotification(template, {
        webUrl: this.config.WEB_PUBLIC_URL.replace(/\/+$/, ''),
        ...item.data,
      });
    } catch (error) {
      // Ошибка шаблона или данных — не транспортная: повтор не исправит.
      return this.failPermanently(item, describe(error));
    }

    try {
      const delivery = await this.mail.send({
        to: item.recipientEmail,
        subject: rendered.subject,
        text: rendered.text,
      });
      await this.outbox.markSent(item.id, new Date());
      await this.outbox.logDelivery({
        outboxId: item.id,
        channel: 'EMAIL',
        recipientEmail: item.recipientEmail,
        provider: delivery.provider,
        messageId: delivery.messageId,
        status: 'SENT',
        error: null,
      });
      return 'sent';
    } catch (error) {
      return this.handleTransportError(item, describe(error));
    }
  }

  private async handleTransportError(
    item: ClaimedNotification,
    message: string,
  ): Promise<Outcome> {
    if (item.attempts >= this.config.NOTIFICATION_MAX_ATTEMPTS) {
      return this.failPermanently(item, message);
    }

    const runAfter = nextNotificationRunAfter(
      item.attempts,
      this.config.NOTIFICATION_RETRY_BASE_SECONDS,
    );
    await this.outbox.scheduleRetry(item.id, runAfter, message);
    this.logger.warn(
      `письмо ${item.id} (${item.templateCode}), попытка ${item.attempts}: ${message}`,
    );
    return 'retried';
  }

  private async failPermanently(item: ClaimedNotification, message: string): Promise<Outcome> {
    await this.outbox.markFailed(item.id, message);
    await this.outbox.logDelivery({
      outboxId: item.id,
      channel: 'EMAIL',
      recipientEmail: item.recipientEmail,
      provider: this.config.MAIL_TRANSPORT,
      messageId: null,
      status: 'FAILED',
      error: message,
    });
    this.logger.error(`письмо ${item.id} (${item.templateCode}) не отправлено: ${message}`);
    return 'failed';
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

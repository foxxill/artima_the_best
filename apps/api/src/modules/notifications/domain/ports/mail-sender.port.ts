/** Готовое письмо: только текст — HTML и вложения в программу не входят (ADR-0010). */
export interface MailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

/** Факт передачи провайдеру: `messageId` — его идентификатор, а не гарантия доставки. */
export interface MailDelivery {
  readonly provider: string;
  readonly messageId: string;
}

/**
 * Порт отправки писем (этап 0.4, ADR-0010). Единственный потребитель — воркер outbox:
 * домен и сервисы приложения не имеют права отправлять письма напрямую.
 * Реализация до `D-09` — `FileMailSender` (`ST-01`), затем SMTP/API-адаптер.
 */
export abstract class MailSender {
  abstract send(message: MailMessage): Promise<MailDelivery>;
}

import type {
  PaymentEventRecord,
  PaymentRecord,
  PaymentSplitRecord,
  PayoutAccountRecord,
  RecordPaymentEventInput,
} from './payment.entity.js';
import type { PaymentSplitStatus, PaymentStatus } from './payment-status.js';

/**
 * Хранилище платежей (этап 6.4). Реализация — `infrastructure/prisma-payment.repository.ts`:
 * `application/` не имеет права импортировать Prisma Client.
 */
export abstract class PaymentRepository {
  abstract findById(paymentId: string): Promise<PaymentRecord | null>;

  abstract findByOrderId(orderId: string): Promise<PaymentRecord | null>;

  abstract listSplits(paymentId: string): Promise<PaymentSplitRecord[]>;

  /**
   * Записать событие вебхука. `created = false` — событие с таким `providerEventId`
   * уже приходило: повторная доставка не применяется второй раз.
   */
  abstract recordEvent(
    input: RecordPaymentEventInput,
  ): Promise<{ readonly created: boolean; readonly eventId: string }>;

  abstract markEventProcessed(eventId: string): Promise<void>;

  abstract findEventByProviderId(providerEventId: string): Promise<PaymentEventRecord | null>;

  abstract updatePaymentStatus(
    paymentId: string,
    status: PaymentStatus,
    paidAt: Date | null,
  ): Promise<void>;

  /** Доли платежа переходят в статус вместе с платежом (сейчас доля одна). */
  abstract updateSplitsStatus(
    paymentId: string,
    status: PaymentSplitStatus,
    at: Date,
  ): Promise<void>;

  abstract findPayoutAccount(shopId: string): Promise<PayoutAccountRecord | null>;

  abstract upsertPayoutAccount(input: {
    readonly shopId: string;
    readonly provider: string;
    readonly requisites: unknown;
    readonly verifiedAt: Date | null;
  }): Promise<PayoutAccountRecord>;
}

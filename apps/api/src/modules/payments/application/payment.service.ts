import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  OrderService,
  PaymentProvider,
  type PaymentWebhookEvent,
  type PaymentWebhookInput,
} from '../../orders/index.js';
import type { PaymentStatusView } from '../domain/payment.entity.js';
import {
  paymentStatusForEvent,
  splitStatusFor,
  type PaymentStatus,
} from '../domain/payment-status.js';
import { PaymentRepository } from '../domain/payment.repository.js';

/** Ответ `POST /api/payments/webhook` (этап 6.4): повтор не применяется второй раз. */
export interface PaymentWebhookResult {
  readonly received: true;
  readonly processed: boolean;
  readonly duplicate: boolean;
}

/**
 * Платежи (этап 6.4): приём вебхуков провайдера и статус платежа. Подпись
 * проверяет адаптер (`verifyWebhook`), идемпотентность — `PaymentEvent.providerEventId`.
 */
@Injectable()
export class PaymentService {
  constructor(
    private readonly payments: PaymentRepository,
    private readonly provider: PaymentProvider,
    private readonly orders: OrderService,
  ) {}

  async handleWebhook(input: PaymentWebhookInput): Promise<PaymentWebhookResult> {
    const verification = this.provider.verifyWebhook(input);
    if (!verification.valid) {
      throw DomainError.unauthorized(
        'WEBHOOK_SIGNATURE_INVALID',
        'Подпись вебхука недействительна',
      );
    }
    const event = verification.event;
    if (!event) {
      // Подпись верна, но событие не разобрано или неизвестно: подтверждаем приём,
      // чтобы провайдер не повторял доставку бесконечно.
      return { received: true, processed: false, duplicate: false };
    }

    const recorded = await this.payments.recordEvent({
      provider: this.provider.name,
      providerEventId: event.eventId,
      type: event.type,
      paymentId: event.paymentId,
      orderId: event.orderId,
      payload: parsePayload(input.rawBody),
    });
    if (!recorded.created) {
      return { received: true, processed: false, duplicate: true };
    }

    await this.apply(event);
    await this.payments.markEventProcessed(recorded.eventId);
    return { received: true, processed: true, duplicate: false };
  }

  /** `GET /api/payments/:id/status`: платёж виден покупателю заказа и владельцу бренда. */
  async getStatus(paymentId: string, userId: string): Promise<PaymentStatusView> {
    const payment = await this.payments.findById(paymentId);
    if (!payment) {
      throw DomainError.notFound('PAYMENT_NOT_FOUND', 'Платёж не найден');
    }
    // Чужой платёж не раскрывается: `orders` отвечает `404 ORDER_NOT_FOUND`.
    await this.orders.getForUser(userId, payment.orderId);
    const splits = await this.payments.listSplits(payment.id);
    return {
      paymentId: payment.id,
      orderId: payment.orderId,
      provider: payment.provider,
      status: payment.status,
      amountMinor: payment.amountMinor,
      platformFeeMinor: payment.platformFeeMinor,
      sellerPayoutMinor: payment.sellerPayoutMinor,
      confirmationUrl: payment.confirmationUrl,
      paidAt: payment.paidAt,
      splits: splits.map((split) => ({
        orderId: split.orderId,
        amountMinor: split.amountMinor,
        platformFeeMinor: split.platformFeeMinor,
        sellerPayoutMinor: split.sellerPayoutMinor,
        status: split.status,
        captureMode: split.captureMode,
        capturedAt: split.capturedAt,
        cancelledAt: split.cancelledAt,
      })),
    };
  }

  /** Применение события: статус платежа, доля заказа и переход заказа. */
  private async apply(event: PaymentWebhookEvent): Promise<void> {
    const payment = event.paymentId
      ? await this.payments.findById(event.paymentId)
      : event.orderId
        ? await this.payments.findByOrderId(event.orderId)
        : null;
    if (!payment) {
      // Событие по неизвестному платежу фиксируем и не падаем: провайдер не должен
      // повторять доставку из-за чужой ошибки.
      return;
    }

    const status = paymentStatusForEvent(event.type);
    const now = new Date();
    await this.payments.updatePaymentStatus(
      payment.id,
      status,
      isPaidStatus(status) ? now : null,
    );
    await this.payments.updateSplitsStatus(payment.id, splitStatusFor(status), now);

    if (event.type === 'payment.captured') {
      await this.orders.confirmPaidByPayment(payment.orderId);
      return;
    }
    if (event.type === 'payment.failed' || event.type === 'payment.cancelled') {
      await this.orders.failByPayment(
        payment.orderId,
        event.type === 'payment.failed' ? 'Оплата не прошла' : 'Платёж отменён провайдером',
      );
    }
  }
}

function isPaidStatus(status: PaymentStatus): boolean {
  return status === 'CAPTURED' || status === 'SUCCEEDED';
}

/** Тело события в JSONB: неразобранное тело храним как `{ raw }`, а не теряем. */
function parsePayload(rawBody: string): unknown {
  try {
    return JSON.parse(rawBody) as unknown;
  } catch {
    return { raw: rawBody };
  }
}

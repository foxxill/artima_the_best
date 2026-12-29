import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  PAYMENT_WEBHOOK_TYPES,
  PaymentProvider,
  type CreatePaymentInput,
  type PaymentAction,
  type PaymentCaptureResult,
  type PaymentConfirmation,
  type PaymentInitResult,
  type PaymentMode,
  type PaymentWebhookEvent,
  type PaymentWebhookInput,
  type PaymentWebhookType,
  type PaymentWebhookVerification,
} from '../../orders/index.js';
import { mapProviderStatus } from '../domain/payment-status.js';

/** Заголовок подписи вебхука (этап 6.4): HMAC-SHA256 по сырому телу запроса. */
export const PAYMENT_SIGNATURE_HEADER = 'x-payment-signature';

/**
 * Заглушка проходит тот же путь, что реальный провайдер: сделка + платёж + доля
 * по заказу (`D-08`). `auto` подтверждает сразу, `manual` ждёт `/dev/pay/:orderId`
 * (3DS-заглушка: `REQUIRES_ACTION` + `confirmationUrl`).
 */
@Injectable()
export class FakePaymentProvider extends PaymentProvider {
  readonly name = 'fake';

  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    super();
  }

  get mode(): PaymentMode {
    return this.config.PAYMENT_FAKE_MODE;
  }

  async createIntent(input: CreatePaymentInput): Promise<PaymentInitResult> {
    const auto = this.mode === 'auto';
    const captureMode = input.captureMode === 'immediate' ? 'IMMEDIATE' : 'ON_ACCEPT';

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.payment.findFirst({ where: { orderId: input.orderId } });
      if (existing) {
        return {
          dealId: existing.dealId,
          paymentId: existing.id,
          status: toInitStatus(existing.status),
          confirmationUrl: existing.confirmationUrl,
          providerPaymentId: existing.providerPaymentId,
        };
      }

      const deal = await tx.paymentDeal.upsert({
        where: { orderId: input.orderId },
        create: {
          orderId: input.orderId,
          provider: this.name,
          providerDealId: `fake-deal-${input.orderId}`,
          amountMinor: input.amountMinor,
          feeMinor: 0,
          status: 'ACTIVE',
          expiresAt: input.expiresAt,
        },
        update: {
          amountMinor: input.amountMinor,
          status: 'ACTIVE',
          expiresAt: input.expiresAt,
        },
      });

      const now = new Date();
      const payment = await tx.payment.create({
        data: {
          dealId: deal.id,
          orderId: input.orderId,
          provider: this.name,
          providerPaymentId: auto ? `fake-payment-${input.orderId}` : null,
          amountMinor: input.amountMinor,
          platformFeeMinor: input.platformFeeMinor,
          sellerPayoutMinor: input.sellerPayoutMinor,
          status: auto ? 'SUCCEEDED' : 'REQUIRES_ACTION',
          confirmationUrl: auto
            ? null
            : `${this.config.WEB_PUBLIC_URL}${confirmationPath(this.config.PAYMENT_FAKE_UI, input.orderId)}`,
          paidAt: auto ? now : null,
        },
      });

      // Доля заказа (`D-08`): в auto-режиме деньги уже списаны, в manual — ждут 3DS.
      await tx.paymentSplit.create({
        data: {
          paymentId: payment.id,
          orderId: input.orderId,
          amountMinor: input.amountMinor,
          platformFeeMinor: input.platformFeeMinor,
          sellerPayoutMinor: input.sellerPayoutMinor,
          status: auto ? 'CAPTURED' : 'AUTHORIZED',
          captureMode,
          capturedAt: auto ? now : null,
        },
      });

      return {
        dealId: deal.id,
        paymentId: payment.id,
        status: auto ? 'SUCCEEDED' : 'REQUIRES_ACTION',
        confirmationUrl: payment.confirmationUrl,
        providerPaymentId: payment.providerPaymentId,
      };
    });
  }

  async confirmPayment(
    orderId: string,
    action: PaymentAction,
  ): Promise<PaymentConfirmation> {
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: { orderId, provider: this.name },
        orderBy: { createdAt: 'desc' },
      });
      if (!payment) {
        throw DomainError.notFound('PAYMENT_NOT_FOUND', 'Платёж не найден');
      }

      if (payment.status === 'SUCCEEDED' && action === 'approve') {
        return {
          paymentId: payment.id,
          status: 'SUCCEEDED',
          providerPaymentId: payment.providerPaymentId,
        };
      }
      if (payment.status !== 'REQUIRES_ACTION') {
        throw DomainError.conflict(
          'INVALID_PAYMENT_STATUS',
          'Платёж уже не ожидает подтверждения',
          { status: payment.status },
        );
      }

      const now = new Date();
      if (action === 'decline') {
        const failed = await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'FAILED' },
        });
        await tx.paymentDeal.update({
          where: { id: payment.dealId },
          data: { status: 'CANCELLED' },
        });
        await tx.paymentSplit.updateMany({
          where: { paymentId: payment.id },
          data: { status: 'CANCELLED', cancelledAt: now },
        });
        return {
          paymentId: failed.id,
          status: 'FAILED',
          providerPaymentId: failed.providerPaymentId,
        };
      }

      const succeeded = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: 'SUCCEEDED',
          paidAt: now,
          providerPaymentId: `fake-payment-${orderId}`,
        },
      });
      await tx.paymentDeal.update({
        where: { id: payment.dealId },
        data: { status: 'CLOSED' },
      });
      await tx.paymentSplit.updateMany({
        where: { paymentId: payment.id },
        data: { status: 'CAPTURED', capturedAt: now },
      });
      return {
        paymentId: succeeded.id,
        status: 'SUCCEEDED',
        providerPaymentId: succeeded.providerPaymentId,
      };
    });
  }

  /**
   * Списание доли заказа (`D-08`): вызывается при принятии заказа брендом
   * (этап 7.1). Авторизованный платёж становится `CAPTURED`, уже списанный —
   * идемпотентный ответ.
   */
  async capture(orderId: string): Promise<PaymentCaptureResult> {
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findFirst({
        where: { orderId, provider: this.name },
        orderBy: { createdAt: 'desc' },
      });
      if (!payment) {
        throw DomainError.notFound('PAYMENT_NOT_FOUND', 'Платёж не найден');
      }
      if (payment.status === 'CAPTURED' || payment.status === 'SUCCEEDED') {
        return {
          paymentId: payment.id,
          orderId,
          status: payment.status === 'CAPTURED' ? 'CAPTURED' : 'SUCCEEDED',
          capturedAt: payment.paidAt ?? payment.updatedAt,
        };
      }
      if (payment.status !== 'AUTHORIZED') {
        throw DomainError.conflict(
          'INVALID_PAYMENT_STATUS',
          'Списать можно только авторизованный платёж',
          { status: payment.status },
        );
      }

      const now = new Date();
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: 'CAPTURED', paidAt: now },
      });
      await tx.paymentDeal.update({
        where: { id: payment.dealId },
        data: { status: 'CLOSED' },
      });
      await tx.paymentSplit.updateMany({
        where: { paymentId: payment.id },
        data: { status: 'CAPTURED', capturedAt: now },
      });
      return { paymentId: payment.id, orderId, status: 'CAPTURED', capturedAt: now };
    });
  }

  /**
   * Аннулирование без возврата: неоплаченный или авторизованный платёж закрывается,
   * доля заказа становится `CANCELLED`. Списание (auto-режим) не отменяется —
   * для него есть `refund` (этап 8.4).
   */
  async cancel(orderId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const cancelled = await tx.payment.findMany({
        where: { orderId, status: { in: ['CREATED', 'REQUIRES_ACTION', 'AUTHORIZED'] } },
        select: { id: true },
      });
      const ids = cancelled.map((row) => row.id);
      if (ids.length > 0) {
        await tx.payment.updateMany({
          where: { id: { in: ids } },
          data: { status: 'CANCELLED' },
        });
        await tx.paymentSplit.updateMany({
          where: { paymentId: { in: ids } },
          data: { status: 'CANCELLED', cancelledAt: now },
        });
      }
      await tx.paymentDeal.updateMany({
        where: { orderId, status: 'ACTIVE' },
        data: { status: 'CANCELLED' },
      });
    });
  }

  /** В MVP денег нет: возврат — осознанная заглушка, статус заказа меняет `orders`. */
  async refund(orderId: string): Promise<void> {
    await Promise.resolve(orderId);
  }

  /**
   * Проверка подписи вебхука (этап 6.4): HMAC-SHA256 по сырому телу запроса.
   * Тело события: `{ id, type, paymentId?, orderId? }`.
   */
  verifyWebhook(input: PaymentWebhookInput): PaymentWebhookVerification {
    const header = input.headers[PAYMENT_SIGNATURE_HEADER];
    const signature = Array.isArray(header) ? header[0] : header;
    if (
      !signature ||
      !isValidSignature(input.rawBody, signature, this.config.PAYMENT_WEBHOOK_SECRET)
    ) {
      return { valid: false, event: null };
    }

    return { valid: true, event: parseWebhookEvent(input.rawBody) };
  }
}

/** Подпись тела: hex HMAC-SHA256, сравнение без утечки по времени. */
export function signWebhookBody(rawBody: string, secret: string): string {
  return createHmac('sha256', secret).update(rawBody).digest('hex');
}

function isValidSignature(rawBody: string, signature: string, secret: string): boolean {
  const expected = Buffer.from(signWebhookBody(rawBody, secret), 'utf8');
  const actual = Buffer.from(signature.trim().toLowerCase(), 'utf8');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function parseWebhookEvent(rawBody: string): PaymentWebhookEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  const eventId = typeof record.id === 'string' ? record.id.trim() : '';
  const type = typeof record.type === 'string' ? record.type : '';
  if (eventId.length === 0 || !isWebhookType(type)) {
    return null;
  }
  return {
    eventId,
    type,
    paymentId: typeof record.paymentId === 'string' ? record.paymentId : null,
    orderId: typeof record.orderId === 'string' ? record.orderId : null,
  };
}

function isWebhookType(value: string): value is PaymentWebhookType {
  return (PAYMENT_WEBHOOK_TYPES as readonly string[]).includes(value);
}

function toInitStatus(status: string): 'SUCCEEDED' | 'AUTHORIZED' | 'REQUIRES_ACTION' | 'FAILED' {
  const mapped = mapProviderStatus(status);
  if (mapped === 'SUCCEEDED' || mapped === 'AUTHORIZED' || mapped === 'REQUIRES_ACTION') {
    return mapped;
  }
  return 'FAILED';
}

/**
 * SBP — только UI-режим той же fake-заглушки: провайдер в БД остаётся `fake`,
 * иначе отчёты с фильтром `provider <> 'fake'` начнут считать демо-деньги.
 */
function confirmationPath(ui: 'dev' | 'sbp', orderId: string): string {
  return ui === 'sbp' ? `/pay/sbp/${orderId}` : `/dev/pay/${orderId}`;
}
import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  PaymentProvider,
  type CreatePaymentInput,
  type PaymentAction,
  type PaymentConfirmation,
  type PaymentInitResult,
  type PaymentMode,
} from '../../orders/index.js';

/**
 * Заглушка проходит тот же путь, что реальный провайдер: сделка + платёж.
 * `auto` подтверждает сразу, `manual` ждёт `/dev/pay/:orderId`.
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

  async createPayment(input: CreatePaymentInput): Promise<PaymentInitResult> {
    const auto = this.mode === 'auto';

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
          paidAt: auto ? new Date() : null,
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

      if (action === 'decline') {
        const failed = await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'FAILED' },
        });
        await tx.paymentDeal.update({
          where: { id: payment.dealId },
          data: { status: 'CANCELLED' },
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
          paidAt: new Date(),
          providerPaymentId: `fake-payment-${orderId}`,
        },
      });
      await tx.paymentDeal.update({
        where: { id: payment.dealId },
        data: { status: 'CLOSED' },
      });
      return {
        paymentId: succeeded.id,
        status: 'SUCCEEDED',
        providerPaymentId: succeeded.providerPaymentId,
      };
    });
  }

  async cancelPayment(orderId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.payment.updateMany({
        where: { orderId, status: { in: ['CREATED', 'REQUIRES_ACTION'] } },
        data: { status: 'CANCELLED' },
      });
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
}

function toInitStatus(status: string): 'SUCCEEDED' | 'REQUIRES_ACTION' | 'FAILED' {
  if (status === 'SUCCEEDED') return 'SUCCEEDED';
  if (status === 'REQUIRES_ACTION') return 'REQUIRES_ACTION';
  return 'FAILED';
}

/**
 * SBP — только UI-режим той же fake-заглушки: провайдер в БД остаётся `fake`,
 * иначе отчёты с фильтром `provider <> 'fake'` начнут считать демо-деньги.
 */
function confirmationPath(ui: 'dev' | 'sbp', orderId: string): string {
  return ui === 'sbp' ? `/pay/sbp/${orderId}` : `/dev/pay/${orderId}`;
}
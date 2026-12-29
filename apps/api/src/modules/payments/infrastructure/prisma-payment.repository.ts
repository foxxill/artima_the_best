import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type {
  PaymentEventRecord,
  PaymentRecord,
  PaymentSplitRecord,
  PayoutAccountRecord,
  RecordPaymentEventInput,
} from '../domain/payment.entity.js';
import type { PaymentSplitStatus, PaymentStatus } from '../domain/payment-status.js';
import { PaymentRepository } from '../domain/payment.repository.js';

/** Prisma-реализация хранилища платежей (этап 6.4): только схема `payments`. */
@Injectable()
export class PrismaPaymentRepository extends PaymentRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findById(paymentId: string): Promise<PaymentRecord | null> {
    const row = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    return row ? toPayment(row) : null;
  }

  async findByOrderId(orderId: string): Promise<PaymentRecord | null> {
    const row = await this.prisma.payment.findFirst({
      where: { orderId },
      orderBy: { createdAt: 'desc' },
    });
    return row ? toPayment(row) : null;
  }

  async listSplits(paymentId: string): Promise<PaymentSplitRecord[]> {
    const rows = await this.prisma.paymentSplit.findMany({
      where: { paymentId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toSplit);
  }

  async recordEvent(
    input: RecordPaymentEventInput,
  ): Promise<{ readonly created: boolean; readonly eventId: string }> {
    try {
      const event = await this.prisma.paymentEvent.create({
        data: {
          provider: input.provider,
          providerEventId: input.providerEventId,
          type: input.type,
          paymentId: input.paymentId,
          orderId: input.orderId,
          payload: (input.payload ?? {}) as Prisma.InputJsonValue,
        },
        select: { id: true },
      });
      return { created: true, eventId: event.id };
    } catch (error) {
      // Уникальный индекс `providerEventId` — идемпотентность вебхука (этап 6.4).
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const existing = await this.prisma.paymentEvent.findUniqueOrThrow({
          where: { providerEventId: input.providerEventId },
          select: { id: true },
        });
        return { created: false, eventId: existing.id };
      }
      throw error;
    }
  }

  async markEventProcessed(eventId: string): Promise<void> {
    await this.prisma.paymentEvent.update({
      where: { id: eventId },
      data: { processedAt: new Date() },
    });
  }

  async findEventByProviderId(providerEventId: string): Promise<PaymentEventRecord | null> {
    const row = await this.prisma.paymentEvent.findUnique({ where: { providerEventId } });
    return row
      ? {
          id: row.id,
          provider: row.provider,
          providerEventId: row.providerEventId,
          type: row.type,
          paymentId: row.paymentId,
          orderId: row.orderId,
          processedAt: row.processedAt,
          createdAt: row.createdAt,
        }
      : null;
  }

  async updatePaymentStatus(
    paymentId: string,
    status: PaymentStatus,
    paidAt: Date | null,
  ): Promise<void> {
    await this.prisma.payment.update({
      where: { id: paymentId },
      data: { status, ...(paidAt ? { paidAt } : {}) },
    });
  }

  async updateSplitsStatus(
    paymentId: string,
    status: PaymentSplitStatus,
    at: Date,
  ): Promise<void> {
    // CHECK-инварианты: `CAPTURED` требует дату списания, `CANCELLED` — дату отмены.
    await this.prisma.paymentSplit.updateMany({
      where: { paymentId },
      data: {
        status,
        ...(status === 'CAPTURED' ? { capturedAt: at } : {}),
        ...(status === 'CANCELLED' ? { cancelledAt: at } : {}),
      },
    });
  }

  async findPayoutAccount(shopId: string): Promise<PayoutAccountRecord | null> {
    const row = await this.prisma.payoutAccount.findUnique({ where: { shopId } });
    return row
      ? {
          id: row.id,
          shopId: row.shopId,
          provider: row.provider,
          requisites: row.requisites,
          verifiedAt: row.verifiedAt,
        }
      : null;
  }

  async upsertPayoutAccount(input: {
    readonly shopId: string;
    readonly provider: string;
    readonly requisites: unknown;
    readonly verifiedAt: Date | null;
  }): Promise<PayoutAccountRecord> {
    const requisites = (input.requisites ?? {}) as Prisma.InputJsonValue;
    const row = await this.prisma.payoutAccount.upsert({
      where: { shopId: input.shopId },
      create: {
        shopId: input.shopId,
        provider: input.provider,
        requisites,
        verifiedAt: input.verifiedAt,
      },
      update: { provider: input.provider, requisites, verifiedAt: input.verifiedAt },
    });
    return {
      id: row.id,
      shopId: row.shopId,
      provider: row.provider,
      requisites: row.requisites,
      verifiedAt: row.verifiedAt,
    };
  }
}

function toPayment(row: {
  id: string;
  dealId: string;
  orderId: string;
  provider: string;
  providerPaymentId: string | null;
  amountMinor: number;
  platformFeeMinor: number;
  sellerPayoutMinor: number;
  status: string;
  confirmationUrl: string | null;
  paidAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): PaymentRecord {
  return {
    id: row.id,
    dealId: row.dealId,
    orderId: row.orderId,
    provider: row.provider,
    providerPaymentId: row.providerPaymentId,
    amountMinor: row.amountMinor,
    platformFeeMinor: row.platformFeeMinor,
    sellerPayoutMinor: row.sellerPayoutMinor,
    status: row.status as PaymentStatus,
    confirmationUrl: row.confirmationUrl,
    paidAt: row.paidAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function toSplit(row: {
  id: string;
  paymentId: string;
  orderId: string;
  amountMinor: number;
  platformFeeMinor: number;
  sellerPayoutMinor: number;
  status: string;
  captureMode: string;
  capturedAt: Date | null;
  cancelledAt: Date | null;
}): PaymentSplitRecord {
  return {
    id: row.id,
    paymentId: row.paymentId,
    orderId: row.orderId,
    amountMinor: row.amountMinor,
    platformFeeMinor: row.platformFeeMinor,
    sellerPayoutMinor: row.sellerPayoutMinor,
    status: row.status as PaymentSplitStatus,
    captureMode: row.captureMode as PaymentSplitRecord['captureMode'],
    capturedAt: row.capturedAt,
    cancelledAt: row.cancelledAt,
  };
}

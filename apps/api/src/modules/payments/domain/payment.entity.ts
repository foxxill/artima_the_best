import type { PaymentCaptureMode, PaymentSplitStatus, PaymentStatus } from './payment-status.js';

/** Платёж в БД (`payments.Payment`): сумма, комиссия и выплата — целые копейки. */
export interface PaymentRecord {
  readonly id: string;
  readonly dealId: string;
  readonly orderId: string;
  readonly provider: string;
  readonly providerPaymentId: string | null;
  readonly amountMinor: number;
  readonly platformFeeMinor: number;
  readonly sellerPayoutMinor: number;
  readonly status: PaymentStatus;
  readonly confirmationUrl: string | null;
  readonly paidAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Доля платежа по заказу бренда (`payments.PaymentSplit`, этап 6.4). */
export interface PaymentSplitRecord {
  readonly id: string;
  readonly paymentId: string;
  readonly orderId: string;
  readonly amountMinor: number;
  readonly platformFeeMinor: number;
  readonly sellerPayoutMinor: number;
  readonly status: PaymentSplitStatus;
  readonly captureMode: PaymentCaptureMode;
  readonly capturedAt: Date | null;
  readonly cancelledAt: Date | null;
}

/** Событие вебхука (`payments.PaymentEvent`): ключ идемпотентности — `providerEventId`. */
export interface PaymentEventRecord {
  readonly id: string;
  readonly provider: string;
  readonly providerEventId: string;
  readonly type: string;
  readonly paymentId: string | null;
  readonly orderId: string | null;
  readonly processedAt: Date | null;
  readonly createdAt: Date;
}

export interface RecordPaymentEventInput {
  readonly provider: string;
  readonly providerEventId: string;
  readonly type: string;
  readonly paymentId: string | null;
  readonly orderId: string | null;
  readonly payload: unknown;
}

/** Реквизиты выплат бренда (`payments.PayoutAccount`, база выплат §5.12). */
export interface PayoutAccountRecord {
  readonly id: string;
  readonly shopId: string;
  readonly provider: string;
  readonly requisites: unknown;
  readonly verifiedAt: Date | null;
}

export interface PaymentSplitView {
  readonly orderId: string;
  readonly amountMinor: number;
  readonly platformFeeMinor: number;
  readonly sellerPayoutMinor: number;
  readonly status: PaymentSplitStatus;
  readonly captureMode: PaymentCaptureMode;
  readonly capturedAt: Date | null;
  readonly cancelledAt: Date | null;
}

/** `GET /api/payments/:id/status` (этап 6.4): статус платежа и его доли по заказам. */
export interface PaymentStatusView {
  readonly paymentId: string;
  readonly orderId: string;
  readonly provider: string;
  readonly status: PaymentStatus;
  readonly amountMinor: number;
  readonly platformFeeMinor: number;
  readonly sellerPayoutMinor: number;
  readonly confirmationUrl: string | null;
  readonly paidAt: Date | null;
  readonly splits: readonly PaymentSplitView[];
}

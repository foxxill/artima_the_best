export type PaymentMode = 'auto' | 'manual';

export type PaymentInitStatus = 'SUCCEEDED' | 'REQUIRES_ACTION' | 'FAILED';
export type PaymentAction = 'approve' | 'decline';

export interface CreatePaymentInput {
  readonly orderId: string;
  readonly amountMinor: number;
  readonly platformFeeMinor: number;
  readonly sellerPayoutMinor: number;
  readonly expiresAt: Date;
}

export interface PaymentInitResult {
  readonly dealId: string;
  readonly paymentId: string;
  readonly status: PaymentInitStatus;
  readonly confirmationUrl: string | null;
  readonly providerPaymentId: string | null;
}

export interface PaymentConfirmation {
  readonly paymentId: string;
  readonly status: 'SUCCEEDED' | 'FAILED';
  readonly providerPaymentId: string | null;
}

/**
 * Порт платёжного провайдера. `orders` зависит только от него; адаптер
 * (`fake`, позже ЮKassa) живёт в `payments` и регистрируется в AppModule.
 */
export abstract class PaymentProvider {
  abstract readonly name: string;
  abstract readonly mode: PaymentMode;

  abstract createPayment(input: CreatePaymentInput): Promise<PaymentInitResult>;

  /** Ручное подтверждение/отклонение в fake-режиме. */
  abstract confirmPayment(
    orderId: string,
    action: PaymentAction,
  ): Promise<PaymentConfirmation>;

  /** Отмена неоплаченного заказа: платёж и сделка закрываются. */
  abstract cancelPayment(orderId: string): Promise<void>;

  /** Возврат после отмены оплаченного заказа. В MVP-заглушке — no-op. */
  abstract refund(orderId: string): Promise<void>;
}
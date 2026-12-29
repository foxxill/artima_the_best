export type PaymentMode = 'auto' | 'manual';

export type PaymentInitStatus = 'SUCCEEDED' | 'AUTHORIZED' | 'REQUIRES_ACTION' | 'FAILED';
export type PaymentAction = 'approve' | 'decline';

/**
 * Когда списывать долю заказа (`D-08`, этап 6.4): `on_accept` — по принятию
 * брендом, `immediate` — сразу (`MADE_TO_ORDER`/`PREORDER`, списание + hold).
 */
export type PaymentCaptureMode = 'on_accept' | 'immediate';

export interface CreatePaymentInput {
  readonly orderId: string;
  readonly amountMinor: number;
  readonly platformFeeMinor: number;
  readonly sellerPayoutMinor: number;
  readonly expiresAt: Date;
  /** По умолчанию `on_accept`: списание ждёт принятия заказа брендом. */
  readonly captureMode?: PaymentCaptureMode;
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

/** Результат списания доли заказа (этап 6.4): `CAPTURED` — деньги списаны. */
export interface PaymentCaptureResult {
  readonly paymentId: string;
  readonly orderId: string;
  readonly status: 'CAPTURED' | 'SUCCEEDED';
  readonly capturedAt: Date;
}

/** Типы событий вебхука, которые понимает порт (этап 6.4). */
export const PAYMENT_WEBHOOK_TYPES = [
  'payment.authorized',
  'payment.captured',
  'payment.failed',
  'payment.cancelled',
  'payment.refunded',
] as const;

export type PaymentWebhookType = (typeof PAYMENT_WEBHOOK_TYPES)[number];

export interface PaymentWebhookEvent {
  readonly eventId: string;
  readonly type: PaymentWebhookType;
  readonly paymentId: string | null;
  readonly orderId: string | null;
}

export interface PaymentWebhookInput {
  readonly headers: Readonly<Record<string, string | string[] | undefined>>;
  /** Сырое тело запроса: подпись считается по нему, а не по разобранному JSON. */
  readonly rawBody: string;
}

export interface PaymentWebhookVerification {
  readonly valid: boolean;
  /** `null` — подпись верна, но событие неизвестно или не разобрано. */
  readonly event: PaymentWebhookEvent | null;
}

/**
 * Порт платёжного провайдера. `orders` зависит только от него; адаптер
 * (`fake`, позже ЮKassa) живёт в `payments` и регистрируется в AppModule.
 */
export abstract class PaymentProvider {
  abstract readonly name: string;
  abstract readonly mode: PaymentMode;

  /** Намерение платежа (этап 6.4): авторизация на сумму заказа. */
  abstract createIntent(input: CreatePaymentInput): Promise<PaymentInitResult>;

  /** Ручное подтверждение/отклонение в fake-режиме (3DS-заглушка). */
  abstract confirmPayment(
    orderId: string,
    action: PaymentAction,
  ): Promise<PaymentConfirmation>;

  /** Списание доли заказа (`D-08`): по принятию брендом или сразу. */
  abstract capture(orderId: string): Promise<PaymentCaptureResult>;

  /** Аннулирование неоплаченного/авторизованного платежа без возврата. */
  abstract cancel(orderId: string): Promise<void>;

  /** Возврат после отмены оплаченного заказа. В MVP-заглушке — no-op. */
  abstract refund(orderId: string): Promise<void>;

  /** Проверка подписи вебхука и разбор события (этап 6.4). */
  abstract verifyWebhook(input: PaymentWebhookInput): PaymentWebhookVerification;
}
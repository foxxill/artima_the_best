import type { PaymentWebhookType } from '../../orders/index.js';

/**
 * Статусы платежа (этап 6.4, §5.4 карты): `AUTHORIZED` — сумма захолдирована,
 * `CAPTURED` — списана, `SUCCEEDED` — «оплачен» fake-режима (исторический),
 * `PARTIALLY_REFUNDED`/`REFUNDED` — возвраты (этап 8.4).
 */
export const PAYMENT_STATUSES = [
  'CREATED',
  'REQUIRES_ACTION',
  'AUTHORIZED',
  'CAPTURED',
  'SUCCEEDED',
  'PARTIALLY_REFUNDED',
  'REFUNDED',
  'FAILED',
  'CANCELLED',
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** Состояние доли платежа по заказу бренда (`D-08`). */
export const PAYMENT_SPLIT_STATUSES = ['AUTHORIZED', 'CAPTURED', 'CANCELLED', 'REFUNDED'] as const;

export type PaymentSplitStatus = (typeof PAYMENT_SPLIT_STATUSES)[number];

/** Когда списывать долю заказа: по принятию брендом или сразу. */
export const PAYMENT_CAPTURE_MODES = ['ON_ACCEPT', 'IMMEDIATE'] as const;

export type PaymentCaptureMode = (typeof PAYMENT_CAPTURE_MODES)[number];

/**
 * Статус от провайдера → статус платежа в БД. Неизвестное значение трактуется
 * как `FAILED`: подтвердить оплату по незнакомому статусу опаснее, чем отменить.
 */
export function mapProviderStatus(status: string): PaymentStatus {
  switch (status) {
    case 'SUCCEEDED':
      return 'SUCCEEDED';
    case 'AUTHORIZED':
      return 'AUTHORIZED';
    case 'CAPTURED':
      return 'CAPTURED';
    case 'REQUIRES_ACTION':
      return 'REQUIRES_ACTION';
    case 'CANCELLED':
      return 'CANCELLED';
    case 'REFUNDED':
      return 'REFUNDED';
    case 'PARTIALLY_REFUNDED':
      return 'PARTIALLY_REFUNDED';
    case 'CREATED':
      return 'CREATED';
    default:
      return 'FAILED';
  }
}

/** Статус доли заказа по статусу платежа: деньги и заказ живут в одном состоянии. */
export function splitStatusFor(status: PaymentStatus): PaymentSplitStatus {
  switch (status) {
    case 'CAPTURED':
    case 'SUCCEEDED':
      return 'CAPTURED';
    case 'FAILED':
    case 'CANCELLED':
      return 'CANCELLED';
    case 'REFUNDED':
    case 'PARTIALLY_REFUNDED':
      return 'REFUNDED';
    default:
      return 'AUTHORIZED';
  }
}

/** Статус платежа по типу события вебхука (этап 6.4). */
export function paymentStatusForEvent(type: PaymentWebhookType): PaymentStatus {
  switch (type) {
    case 'payment.authorized':
      return 'AUTHORIZED';
    case 'payment.captured':
      return 'CAPTURED';
    case 'payment.failed':
      return 'FAILED';
    case 'payment.cancelled':
      return 'CANCELLED';
    case 'payment.refunded':
      return 'REFUNDED';
  }
}

/** Терминальные статусы: без нового намерения платёж уже не изменится. */
export function isTerminalPaymentStatus(status: PaymentStatus): boolean {
  return (
    status === 'SUCCEEDED' ||
    status === 'CAPTURED' ||
    status === 'REFUNDED' ||
    status === 'FAILED' ||
    status === 'CANCELLED'
  );
}

/** Деньги списаны: доля заказа закрыта, заказ можно переводить в `PAID`. */
export function isCapturedPaymentStatus(status: PaymentStatus): boolean {
  return status === 'CAPTURED' || status === 'SUCCEEDED';
}

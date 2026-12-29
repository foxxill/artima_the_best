import { describe, expect, it } from 'vitest';
import {
  isCapturedPaymentStatus,
  isTerminalPaymentStatus,
  mapProviderStatus,
  paymentStatusForEvent,
  splitStatusFor,
} from './payment-status.js';

describe('маппинг статусов платежа (этап 6.4)', () => {
  it('статусы провайдера переносятся в статусы платежа', () => {
    expect(mapProviderStatus('SUCCEEDED')).toBe('SUCCEEDED');
    expect(mapProviderStatus('AUTHORIZED')).toBe('AUTHORIZED');
    expect(mapProviderStatus('CAPTURED')).toBe('CAPTURED');
    expect(mapProviderStatus('REQUIRES_ACTION')).toBe('REQUIRES_ACTION');
    expect(mapProviderStatus('CANCELLED')).toBe('CANCELLED');
    expect(mapProviderStatus('REFUNDED')).toBe('REFUNDED');
    expect(mapProviderStatus('PARTIALLY_REFUNDED')).toBe('PARTIALLY_REFUNDED');
  });

  it('неизвестный статус провайдера трактуется как FAILED, а не как оплата', () => {
    expect(mapProviderStatus('PENDING_SOMETHING')).toBe('FAILED');
    expect(mapProviderStatus('')).toBe('FAILED');
  });

  it('доля заказа повторяет состояние денег платежа', () => {
    expect(splitStatusFor('AUTHORIZED')).toBe('AUTHORIZED');
    expect(splitStatusFor('REQUIRES_ACTION')).toBe('AUTHORIZED');
    expect(splitStatusFor('CAPTURED')).toBe('CAPTURED');
    expect(splitStatusFor('SUCCEEDED')).toBe('CAPTURED');
    expect(splitStatusFor('FAILED')).toBe('CANCELLED');
    expect(splitStatusFor('CANCELLED')).toBe('CANCELLED');
    expect(splitStatusFor('REFUNDED')).toBe('REFUNDED');
    expect(splitStatusFor('PARTIALLY_REFUNDED')).toBe('REFUNDED');
  });

  it('события вебхука переводят платёж в соответствующий статус', () => {
    expect(paymentStatusForEvent('payment.authorized')).toBe('AUTHORIZED');
    expect(paymentStatusForEvent('payment.captured')).toBe('CAPTURED');
    expect(paymentStatusForEvent('payment.failed')).toBe('FAILED');
    expect(paymentStatusForEvent('payment.cancelled')).toBe('CANCELLED');
    expect(paymentStatusForEvent('payment.refunded')).toBe('REFUNDED');
  });

  it('терминальные и оплаченные статусы различаются', () => {
    expect(isTerminalPaymentStatus('CAPTURED')).toBe(true);
    expect(isTerminalPaymentStatus('FAILED')).toBe(true);
    expect(isTerminalPaymentStatus('AUTHORIZED')).toBe(false);
    expect(isTerminalPaymentStatus('REQUIRES_ACTION')).toBe(false);
    expect(isCapturedPaymentStatus('CAPTURED')).toBe(true);
    expect(isCapturedPaymentStatus('SUCCEEDED')).toBe(true);
    expect(isCapturedPaymentStatus('AUTHORIZED')).toBe(false);
  });
});

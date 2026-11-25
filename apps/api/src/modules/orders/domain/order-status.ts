import type { OrderStatus } from './order.entity.js';

/**
 * Разрешённые переходы MVP §8.1. `REFUNDED` в MVP не достигается, но остаётся
 * в типе: появление реального провайдера не потребует миграции enum.
 */
const TRANSITIONS: Readonly<Record<OrderStatus, readonly OrderStatus[]>> = {
  PENDING_PAYMENT: ['PAID', 'CANCELLED'],
  PAID: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  REFUNDED: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransition(from, to)) {
    throw new Error(`INVALID_STATUS_TRANSITION: ${from} -> ${to}`);
  }
}
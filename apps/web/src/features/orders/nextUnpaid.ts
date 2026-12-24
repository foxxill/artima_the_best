import type { Order } from '../../api/orders-types';

/**
 * Один checkout может породить несколько заказов (по одному на бренд).
 * Возвращает следующий неоплаченный заказ того же checkout, чтобы экран оплаты
 * сам перешёл к нему; `null` — платить больше нечего.
 */
export function findNextUnpaidOrder(orders: readonly Order[], current: Order): Order | null {
  const next = orders
    .filter(
      (order) =>
        order.checkoutId === current.checkoutId &&
        order.status === 'PENDING_PAYMENT' &&
        order.id !== current.id,
    )
    .sort(byNumber)[0];
  return next ?? null;
}

/** Позиция заказа среди заказов того же checkout: «Заказ N из M» (нумерация с 1). */
export function checkoutPosition(
  orders: readonly Order[],
  current: Order,
): { index: number; total: number } {
  const sameCheckout = orders
    .filter((order) => order.checkoutId === current.checkoutId)
    .sort(byNumber);
  const position = sameCheckout.findIndex((order) => order.id === current.id);
  return { index: position >= 0 ? position + 1 : 0, total: sameCheckout.length };
}

function byNumber(left: Order, right: Order): number {
  if (left.number < right.number) {
    return -1;
  }
  return left.number > right.number ? 1 : 0;
}

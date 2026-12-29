import { describe, expect, it } from 'vitest';
import type { Order, OrderStatus } from '../../api/orders-types';
import { checkoutPosition, findNextUnpaidOrder } from './nextUnpaid';

function makeOrder(
  id: string,
  number: string,
  checkoutId = 'c1',
  status: OrderStatus = 'PENDING_PAYMENT',
): Order {
  return {
    id,
    number,
    checkoutId,
    buyerUserId: 'u1',
    buyerEmailSnapshot: 'buyer@example.com',
    shopId: `shop-${id}`,
    status,
    currency: 'RUB',
    itemsTotalMinor: 100_000,
    shippingCostMinor: 0,
    totalMinor: 100_000,
    commissionRateBps: 1000,
    platformFeeMinor: 10_000,
    sellerPayoutMinor: 90_000,
    shippingMethodName: 'Самовывоз',
    isPickupSnapshot: true,
    shippingAddress: null,
    shippingNotes: null,
    buyerContacts: { name: 'Иван', phone: '+7 900 000-00-00' },
    sellerContacts: null,
    carrierName: null,
    trackingNumber: null,
    paidAt: null,
    shippedAt: null,
    completedAt: null,
    cancelledAt: null,
    cancelReason: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    items: [],
    history: [],
  };
}

describe('findNextUnpaidOrder', () => {
  it('возвращает следующий неоплаченный заказ того же checkout по возрастанию номера', () => {
    const first = makeOrder('o1', 'HM-2026-000001');
    const third = makeOrder('o3', 'HM-2026-000003');
    const second = makeOrder('o2', 'HM-2026-000002');

    expect(findNextUnpaidOrder([third, first, second], first)).toEqual(second);
  });

  it('пропускает оплаченные и заказы других checkout', () => {
    const current = makeOrder('o1', 'HM-2026-000001');
    const paid = makeOrder('o2', 'HM-2026-000002', 'c1', 'PAID');
    const otherCheckout = makeOrder('o3', 'HM-2026-000003', 'c2');
    const pending = makeOrder('o4', 'HM-2026-000004');

    expect(findNextUnpaidOrder([paid, otherCheckout, pending, current], current)).toEqual(pending);
  });

  it('возвращает null, если неоплаченных заказов больше нет', () => {
    const current = makeOrder('o1', 'HM-2026-000001');
    const paid = makeOrder('o2', 'HM-2026-000002', 'c1', 'PAID');

    expect(findNextUnpaidOrder([current, paid], current)).toBeNull();
  });
});

describe('checkoutPosition', () => {
  it('считает позицию по номеру среди заказов того же checkout', () => {
    const first = makeOrder('o1', 'HM-2026-000001');
    const second = makeOrder('o2', 'HM-2026-000002', 'c1', 'PAID');
    const foreign = makeOrder('x1', 'HM-2026-000000', 'c2');

    expect(checkoutPosition([second, foreign, first], second)).toEqual({ index: 2, total: 2 });
    expect(checkoutPosition([second, foreign, first], first)).toEqual({ index: 1, total: 2 });
  });

  it('для единственного заказа в checkout даёт 1 из 1', () => {
    const only = makeOrder('o1', 'HM-2026-000001');

    expect(checkoutPosition([only], only)).toEqual({ index: 1, total: 1 });
  });
});

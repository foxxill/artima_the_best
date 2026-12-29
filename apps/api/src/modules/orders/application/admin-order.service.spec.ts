import { describe, expect, it, vi } from 'vitest';
import type { ShopsService } from '../../shops/index.js';
import { decodeOrderCursor, encodeOrderCursor } from '../domain/order-cursor.js';
import type {
  AdminOrderSummary,
  OrderDetails,
} from '../domain/order.entity.js';
import type { OrderRepository } from '../domain/order.repository.js';
import { AdminOrderService } from './admin-order.service.js';

const createdAt = new Date('2026-12-10T10:00:00.000Z');

function summary(
  partial: Partial<AdminOrderSummary> & Pick<AdminOrderSummary, 'id' | 'number' | 'shopId'>,
): AdminOrderSummary {
  return {
    status: 'PAID',
    totalMinor: 100_000,
    buyerUserId: 'buyer-12345678',
    buyerContacts: { name: 'Анна', phone: '+79000000000' },
    createdAt,
    paidAt: createdAt,
    shippedAt: null,
    completedAt: null,
    ...partial,
  };
}

const first = summary({ id: 'order-1', number: 'ART-2026-000001', shopId: 'shop-1' });
const second = summary({
  id: 'order-2',
  number: 'ART-2026-000002',
  shopId: 'shop-2',
  status: 'SHIPPED',
  buyerContacts: null,
  shippedAt: createdAt,
});

const details: OrderDetails = {
  ...first,
  checkoutId: 'checkout-1',
  buyerEmailSnapshot: 'buyer@example.com',
  currency: 'RUB',
  itemsTotalMinor: 100_000,
  shippingCostMinor: 0,
  commissionRateBps: 1000,
  platformFeeMinor: 10_000,
  sellerPayoutMinor: 90_000,
  shippingMethodId: null,
  shippingMethodName: 'Самовывоз',
  isPickupSnapshot: true,
  shippingAddress: null,
  shippingNotes: null,
  sellerContacts: { name: 'Мастерская', phone: '+79001112233', city: 'Москва', address: null },
  carrierName: null,
  trackingNumber: null,
  cancelledAt: null,
  refundedAt: null,
  cancelReason: null,
  updatedAt: createdAt,
  items: [],
  history: [],
};

interface Stubs {
  orders?: Partial<OrderRepository>;
  shops?: Partial<ShopsService>;
}

function build(stubs: Stubs = {}) {
  const orders = {
    listForAdmin: vi.fn(async () => ({ items: [first, second], nextCursor: null })),
    findById: vi.fn(async (id: string) => (id === first.id ? details : null)),
    ...stubs.orders,
  };
  const shops = {
    getShopsByIds: vi.fn(async (ids: readonly string[]) =>
      ids
        .filter((id) => id === 'shop-1')
        .map((id) => ({ id, name: 'Мастерская керамики', slug: 'keramika' })),
    ),
    ...stubs.shops,
  };

  const service = new AdminOrderService(
    orders as unknown as OrderRepository,
    shops as unknown as ShopsService,
  );
  return { service, orders, shops };
}

describe('AdminOrderService.list', () => {
  it('передаёт фильтры, обогащает бренды и кодирует курсор', async () => {
    const next = { createdAt, id: 'order-12345678' };
    const { service, orders, shops } = build({
      orders: {
        listForAdmin: vi.fn(async () => ({ items: [first, second], nextCursor: next })),
      },
    });

    const page = await service.list({
      q: '000001',
      status: 'PAID',
      shopId: 'shop-1',
      buyerUserId: 'buyer-12345678',
      limit: 20,
    });

    expect(orders.listForAdmin).toHaveBeenCalledWith({
      q: '000001',
      status: 'PAID',
      shopId: 'shop-1',
      buyerUserId: 'buyer-12345678',
      limit: 20,
    });
    expect(shops.getShopsByIds).toHaveBeenCalledWith(['shop-1', 'shop-2']);
    expect(page.items[0]).toMatchObject({
      id: 'order-1',
      shopName: 'Мастерская керамики',
      shopSlug: 'keramika',
    });
    expect(page.items[1]).toMatchObject({ shopName: null, shopSlug: null, buyerContacts: null });
    expect(decodeOrderCursor(page.nextCursor ?? '')).toEqual(next);
  });

  it('пустая страница не запрашивает бренды', async () => {
    const { service, shops } = build({
      orders: { listForAdmin: vi.fn(async () => ({ items: [], nextCursor: null })) },
    });

    await expect(service.list({ limit: 20 })).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
    expect(shops.getShopsByIds).not.toHaveBeenCalled();
  });

  it('декодирует курсор из запроса', async () => {
    const cursor = encodeOrderCursor({ createdAt, id: 'order-12345678' });
    const { service, orders } = build();

    await service.list({ cursor, limit: 10 });

    expect(orders.listForAdmin).toHaveBeenCalledWith({
      cursor: { createdAt, id: 'order-12345678' },
      limit: 10,
    });
  });

  it('битый курсор — 422 INVALID_CURSOR без запроса в БД', async () => {
    const { service, orders } = build();

    await expect(service.list({ cursor: 'garbage', limit: 20 })).rejects.toMatchObject({
      code: 'INVALID_CURSOR',
      httpStatus: 422,
    });
    expect(orders.listForAdmin).not.toHaveBeenCalled();
  });
});

describe('AdminOrderService.get', () => {
  it('возвращает детали заказа', async () => {
    const { service } = build();

    await expect(service.get('order-1')).resolves.toEqual(details);
  });

  it('неизвестный заказ — 404 ORDER_NOT_FOUND', async () => {
    const { service } = build();

    await expect(service.get('missing')).rejects.toMatchObject({
      code: 'ORDER_NOT_FOUND',
      httpStatus: 404,
    });
  });

  it('пробрасывает неожиданную ошибку репозитория', async () => {
    const failure = new Error('db down');
    const { service } = build({
      orders: {
        findById: vi.fn(async () => {
          throw failure;
        }),
      },
    });

    await expect(service.get('order-1')).rejects.toBe(failure);
  });
});
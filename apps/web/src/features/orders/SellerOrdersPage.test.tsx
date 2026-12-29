import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cancelOrder,
  cancelSellerOrder,
  getSellerOrder,
  listSellerOrders,
  shipOrder,
} from '../../api/orders';
import type { Order } from '../../api/orders-types';
import { SellerOrdersPage } from './SellerOrdersPage';

vi.mock('../../api/orders', () => ({
  cancelOrder: vi.fn(),
  cancelSellerOrder: vi.fn(),
  completeOrder: vi.fn(),
  createCheckout: vi.fn(),
  getOrder: vi.fn(),
  getSellerOrder: vi.fn(),
  listOrders: vi.fn(),
  listSellerOrders: vi.fn(),
  payOrder: vi.fn(),
  shipOrder: vi.fn(),
}));

const listMock = vi.mocked(listSellerOrders);
const detailsMock = vi.mocked(getSellerOrder);
const cancelSellerMock = vi.mocked(cancelSellerOrder);
const cancelBuyerMock = vi.mocked(cancelOrder);
const shipMock = vi.mocked(shipOrder);

const order: Order = {
  id: 'o1',
  number: 'A-1001',
  checkoutId: 'ch1',
  buyerUserId: 'u2',
    buyerEmailSnapshot: 'buyer@example.com',
  shopId: 's1',
  status: 'PAID',
  currency: 'RUB',
  itemsTotalMinor: 450_000,
  shippingCostMinor: 30_000,
  totalMinor: 480_000,
  commissionRateBps: 1000,
  platformFeeMinor: 45_000,
  sellerPayoutMinor: 405_000,
  shippingMethodName: 'СДЭК',
  isPickupSnapshot: false,
  shippingAddress: { line: 'Москва, ул. Пример, 1' },
  shippingNotes: null,
  buyerContacts: { name: 'Анна', phone: '+79990000000' },
  sellerContacts: null,
  carrierName: null,
  trackingNumber: null,
  paidAt: '2026-01-02T00:00:00.000Z',
  shippedAt: null,
  completedAt: null,
  cancelledAt: null,
  cancelReason: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  items: [
    {
      id: 'i1',
      productId: 'p1',
      variantId: 'v1',
      titleSnapshot: 'Плед',
      variantTitleSnapshot: 'Серый',
      variantAttributes: {},
      coverUrlSnapshot: null,
      unitPriceMinor: 450_000,
      qty: 1,
      lineTotalMinor: 450_000,
      leadTimeDays: 0,
    },
  ],
  history: [
    {
      id: 'h1',
      fromStatus: null,
      toStatus: 'PAID',
      actorType: 'SYSTEM',
      reason: null,
      createdAt: '2026-01-02T00:00:00.000Z',
    },
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SellerOrdersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listMock.mockResolvedValue([order]);
  detailsMock.mockResolvedValue(order);
  cancelSellerMock.mockResolvedValue({ ...order, status: 'CANCELLED' });
  shipMock.mockResolvedValue({ ...order, status: 'SHIPPED' });
});

describe('SellerOrdersPage', () => {
  it('открывает детали заказа через seller-маршрут', async () => {
    renderPage();

    expect(await screen.findByText('A-1001')).toBeInTheDocument();
    expect(detailsMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Подробнее' }));

    await waitFor(() => expect(detailsMock).toHaveBeenCalledWith('o1'));
    expect(await screen.findByText(/Анна/)).toBeInTheDocument();
    expect(screen.getByText('История')).toBeInTheDocument();
  });

  it('отменяет заказ через seller-маршрут, а не покупательский', async () => {
    renderPage();

    expect(await screen.findByText('A-1001')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Отменить заказ' }));

    await waitFor(() => expect(cancelSellerMock).toHaveBeenCalledWith('o1', 'Отменено продавцом'));
    expect(cancelBuyerMock).not.toHaveBeenCalled();
  });
});

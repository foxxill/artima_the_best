import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getOrder, listOrders, payOrder } from '../../api/orders';
import type { Order, OrderStatus } from '../../api/orders-types';
import { SbpPayPage } from './SbpPayPage';

vi.mock('../../api/orders', () => ({
  getOrder: vi.fn(),
  payOrder: vi.fn(),
  listOrders: vi.fn(),
}));

const getOrderMock = vi.mocked(getOrder);
const payOrderMock = vi.mocked(payOrder);
const listOrdersMock = vi.mocked(listOrders);

function makeOrder(id: string, number: string, status: OrderStatus): Order {
  return {
    id,
    number,
    checkoutId: 'c1',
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

const firstPending = makeOrder('o1', 'HM-2026-000001', 'PENDING_PAYMENT');
const firstPaid = makeOrder('o1', 'HM-2026-000001', 'PAID');
const secondPending = makeOrder('o2', 'HM-2026-000002', 'PENDING_PAYMENT');

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/pay/sbp/o1']}>
        <Routes>
          <Route path="/pay/sbp/:id" element={<SbpPayPage />} />
          <Route path="/orders" element={<div>страница заказа</div>} />
          <Route path="/orders/:id" element={<div>страница заказа</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getOrderMock.mockImplementation(async (id) => (id === 'o1' ? firstPending : secondPending));
  payOrderMock.mockImplementation(async (orderId) => ({
    orderId,
    status: 'PAID',
    paymentStatus: 'SUCCEEDED',
  }));
  listOrdersMock.mockResolvedValue([firstPaid, secondPending]);
});

describe('SbpPayPage', () => {
  it('после оплаты открывает следующий неоплаченный заказ с новым ключом идемпотентности', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Я оплатил через СБП' }));

    await waitFor(() => expect(payOrderMock).toHaveBeenCalledTimes(1));
    expect(payOrderMock.mock.calls[0]?.[0]).toBe('o1');
    expect(payOrderMock.mock.calls[0]?.[1]).toBe('approve');

    expect(await screen.findByText('HM-2026-000002')).toBeInTheDocument();
    expect(await screen.findByText('Заказ 2 из 2')).toBeInTheDocument();

    fireEvent.click(await screen.findByRole('button', { name: 'Я оплатил через СБП' }));

    await waitFor(() => expect(payOrderMock).toHaveBeenCalledTimes(2));
    expect(payOrderMock.mock.calls[1]?.[0]).toBe('o2');
    expect(payOrderMock.mock.calls[1]?.[1]).toBe('approve');
    const firstKey = payOrderMock.mock.calls[0]?.[2];
    const secondKey = payOrderMock.mock.calls[1]?.[2];
    expect(firstKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(secondKey).not.toBe(firstKey);
  });

  it('если список заказов недоступен, открывает страницу оплаченного заказа', async () => {
    listOrdersMock.mockRejectedValue(new Error('API недоступен'));
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Я оплатил через СБП' }));

    expect(await screen.findByText('страница заказа')).toBeInTheDocument();
  });
});

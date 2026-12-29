import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { listOrders } from '../../api/orders';
import type { Order, OrderStatus } from '../../api/orders-types';
import { AccountOrdersPage } from './AccountOrdersPage';

vi.mock('../../api/orders', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/orders')>();
  return { ...actual, listOrders: vi.fn() };
});

const listOrdersMock = vi.mocked(listOrders);

function order(id: string, status: OrderStatus, number: string): Order {
  return {
    id,
    number,
    checkoutId: 'c1',
    buyerUserId: 'u1',
    buyerEmailSnapshot: 'buyer@example.com',
    shopId: 's1',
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
    buyerContacts: null,
    sellerContacts: { name: 'Керамика у моря', phone: null, city: null, address: null },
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

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/account/orders']}>
        <AccountOrdersPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listOrdersMock.mockResolvedValue([]);
});

describe('AccountOrdersPage', () => {
  it('делит заказы на текущие и завершённые', async () => {
    listOrdersMock.mockResolvedValue([
      order('o1', 'PAID', 'HM-2026-000001'),
      order('o2', 'COMPLETED', 'HM-2026-000002'),
      order('o3', 'CANCELLED', 'HM-2026-000003'),
    ]);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Текущие' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Завершённые' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /HM-2026-000001/ })).toHaveAttribute(
      'href',
      '/orders/o1',
    );
    expect(screen.getByRole('link', { name: /HM-2026-000002/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /HM-2026-000003/ })).toBeInTheDocument();
  });

  it('без завершённых заказов не показывает пустой раздел', async () => {
    listOrdersMock.mockResolvedValue([order('o1', 'SHIPPED', 'HM-2026-000001')]);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Текущие' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Завершённые' })).not.toBeInTheDocument();
  });

  it('без заказов предлагает перейти в каталог', async () => {
    renderPage();

    expect(await screen.findByText(/Заказов пока нет/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Перейти в каталог →' })).toHaveAttribute(
      'href',
      '/categories',
    );
  });

  it('показывает ошибку загрузки', async () => {
    listOrdersMock.mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'Требуется вход'));
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Требуется вход');
  });
});

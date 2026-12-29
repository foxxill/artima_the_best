import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CheckoutResponse } from '../../api/orders-types';
import { CheckoutSuccessPage } from './CheckoutSuccessPage';

const sessionState: { data: unknown } = { data: null };

vi.mock('../../app/session', () => ({
  useSession: () => ({ isPending: false, data: sessionState.data }),
}));

const response: CheckoutResponse = {
  checkoutId: 'group-1',
  status: 'COMPLETED',
  totalMinor: 250_000,
  orders: [
    {
      id: 'o1',
      number: 'ART-2026-000001',
      shopId: 'shop-1',
      shopName: 'Мастерская керамики',
      status: 'PAID',
      isPickup: true,
      itemsTotalMinor: 200_000,
      shippingCostMinor: 0,
      totalMinor: 200_000,
      platformFeeMinor: 20_000,
      sellerPayoutMinor: 180_000,
      paymentStatus: 'SUCCEEDED',
      confirmationUrl: null,
    },
    {
      id: 'o2',
      number: 'ART-2026-000002',
      shopId: 'shop-2',
      shopName: 'Мастерская стекла',
      status: 'PAID',
      isPickup: false,
      itemsTotalMinor: 50_000,
      shippingCostMinor: 0,
      totalMinor: 50_000,
      platformFeeMinor: 5_000,
      sellerPayoutMinor: 45_000,
      paymentStatus: 'SUCCEEDED',
      confirmationUrl: null,
    },
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter
        initialEntries={[{ pathname: '/checkout/success/group-1', state: { response } }]}
      >
        <Routes>
          <Route path="/checkout/success/:groupId" element={<CheckoutSuccessPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  sessionState.data = null;
});

describe('CheckoutSuccessPage (COM-06)', () => {
  it('показывает номер группы, заказы брендов и итог', () => {
    renderPage();

    expect(screen.getByText('group-1')).toBeInTheDocument();
    expect(screen.getByText('ART-2026-000001')).toBeInTheDocument();
    expect(screen.getByText('ART-2026-000002')).toBeInTheDocument();
    expect(screen.getByText(/Мастерская стекла/)).toBeInTheDocument();
  });

  it('гостю предлагает создать аккаунт, вошедшему — открыть заказы', () => {
    renderPage();
    expect(screen.getByRole('link', { name: 'Создать аккаунт' })).toBeInTheDocument();

    sessionState.data = { userId: 'u1', email: 'buyer@example.com', roles: ['BUYER'] };
    renderPage();
    expect(screen.getAllByRole('link', { name: 'Мои заказы' }).length).toBeGreaterThan(0);
  });
});

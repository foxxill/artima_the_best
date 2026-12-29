import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Order } from '../../api/orders-types';
import { listOrders } from '../../api/orders';
import { getProfile, updateProfile } from '../../api/profile';
import type { Profile } from '../../api/types';
import { AccountProfilePage } from './AccountProfilePage';

vi.mock('../../app/session', () => ({
  useSession: () => ({
    data: {
      userId: 'u1',
      email: 'anna@example.com',
      roles: ['BUYER', 'SELLER'],
      status: 'ACTIVE',
    },
  }),
}));

vi.mock('../../api/profile', () => ({
  getProfile: vi.fn(),
  updateProfile: vi.fn(),
}));

vi.mock('../../api/orders', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/orders')>();
  return { ...actual, listOrders: vi.fn() };
});

const getProfileMock = vi.mocked(getProfile);
const listOrdersMock = vi.mocked(listOrders);

const profile: Profile = {
  id: 'profile-1',
  accountId: 'u1',
  displayName: 'Анна',
  phone: '+7 900 000-00-00',
  avatarUrl: null,
};

const order: Order = {
  id: 'o1',
  number: 'HM-2026-000001',
  checkoutId: 'c1',
  buyerUserId: 'u1',
    buyerEmailSnapshot: 'buyer@example.com',
  shopId: 's1',
  status: 'PAID',
  currency: 'RUB',
  itemsTotalMinor: 450_000,
  shippingCostMinor: 0,
  totalMinor: 450_000,
  commissionRateBps: 1000,
  platformFeeMinor: 45_000,
  sellerPayoutMinor: 405_000,
  shippingMethodName: 'Самовывоз',
  isPickupSnapshot: true,
  shippingAddress: null,
  shippingNotes: null,
  buyerContacts: { name: 'Анна', phone: '+7 900 000-00-00' },
  sellerContacts: {
    name: 'Керамика у моря',
    phone: null,
    city: 'Санкт-Петербург',
    address: null,
  },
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
  history: [],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AccountProfilePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getProfileMock.mockResolvedValue(profile);
  listOrdersMock.mockResolvedValue([order]);
});

describe('AccountProfilePage', () => {
  it('показывает роли человеческим языком и последний заказ', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Анна' })).toBeInTheDocument();
    expect(screen.getAllByText('anna@example.com').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Покупатель').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Бренд').length).toBeGreaterThan(0);
    expect(
      screen.getAllByRole('link', { name: 'Кабинет бренда' }).length,
    ).toBeGreaterThan(0);

    expect(await screen.findByText('HM-2026-000001')).toBeInTheDocument();
    expect(screen.getByText(/Керамика у моря/)).toBeInTheDocument();
  });

  it('показывает ошибку телефона рядом с полем и не вызывает API', async () => {
    renderPage();

    const phone = await screen.findByLabelText(/Телефон/);
    expect(phone).toHaveAttribute('type', 'tel');
    expect(phone).toHaveAttribute('autocomplete', 'tel');

    fireEvent.change(phone, { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(
      await screen.findByText('Телефон: цифры, пробел, скобки и дефис'),
    ).toBeInTheDocument();
    expect(phone).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(vi.mocked(updateProfile)).not.toHaveBeenCalled());
  });
});

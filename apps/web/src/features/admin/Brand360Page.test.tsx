import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addBrandNote, decideBrand, getBrand360, listApplicationReasons } from '../../api/admin';
import type { Brand360, Shop } from '../../api/types';
import { Brand360Page } from './Brand360Page';

vi.mock('../../api/admin', () => ({
  getBrand360: vi.fn(),
  listApplicationReasons: vi.fn(),
  decideBrand: vi.fn(),
  addBrandNote: vi.fn(),
}));

const brandMock = vi.mocked(getBrand360);
const reasonsMock = vi.mocked(listApplicationReasons);
const decideMock = vi.mocked(decideBrand);
const noteMock = vi.mocked(addBrandNote);

const shop: Shop = {
  id: 's1',
  ownerUserId: 'u1',
  slug: 'anna-shop',
  name: 'Мастерская Анны',
  description: 'Керамика ручной работы',
  story: null,
  specialization: null,
  productionInfo: null,
  productionTerms: null,
  websiteUrl: null,
  coverUrl: null,
  logoMediaId: null,
  coverMediaId: null,
  socialLinks: [],
  city: 'Тверь',
  logoUrl: null,
  contactPhone: null,
  pickupAddress: null,
  returnPolicy: null,
  status: 'ACTIVE',
  isHidden: false,
  shippingPriceMinor: 0,
  pickupAvailable: true,
  vacationFrom: null,
  vacationTo: null,
  vacationMode: null,
  vacationMessage: null,
  closeRequestedAt: null,
  closedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const brand: Brand360 = {
  shop,
  owner: { userId: 'u1', email: 'anna@example.com' },
  application: null,
  onboarding: {
    id: 'ob-1',
    shopId: 's1',
    steps: [
      { code: 'AGREEMENT', title: 'Принять договор продавца', status: 'PENDING' },
      { code: 'GO_LIVE', title: 'Отправить на go-live review', status: 'DONE' },
    ],
    goLiveRequestedAt: '2026-01-03T00:00:00.000Z',
    createdAt: '2026-01-02T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  },
  products: { total: 3, published: 2, draft: 1, archived: 0, hidden: 0 },
  orders: { total: 2, paid: 1, gmvMinor: 450_000, lastOrderAt: '2026-01-05T00:00:00.000Z' },
  decisions: [],
  notes: [
    {
      id: 'n1',
      shopId: 's1',
      authorUserId: 'admin-1',
      body: 'Проверить ассортимент летом',
      createdAt: '2026-01-03T00:00:00.000Z',
    },
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/admin/brands/s1']}>
        <Routes>
          <Route path="/admin/brands/:id" element={<Brand360Page />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Brand360Page', () => {
  beforeEach(() => {
    brandMock.mockReset();
    reasonsMock.mockReset();
    decideMock.mockReset();
    noteMock.mockReset();
    brandMock.mockResolvedValue(brand);
    reasonsMock.mockResolvedValue([]);
  });

  it('показывает профиль, онбординг, товары, заказы и заметки', async () => {
    renderPage();

    expect(await screen.findByText('Мастерская Анны')).toBeInTheDocument();
    expect(screen.getByText('Принять договор продавца')).toBeInTheDocument();
    expect(screen.getByText('Отправить на go-live review')).toBeInTheDocument();
    expect(screen.getByText('Проверить ассортимент летом')).toBeInTheDocument();
    expect(screen.getByText('4 500 ₽')).toBeInTheDocument();
    expect(screen.getByText('anna@example.com')).toBeInTheDocument();
  });

  it('заметка и действие жизненного цикла уходят в API', async () => {
    noteMock.mockResolvedValue({
      id: 'n2',
      shopId: 's1',
      authorUserId: 'admin-1',
      body: 'Новая заметка',
      createdAt: '2026-01-04T00:00:00.000Z',
    });
    decideMock.mockResolvedValue({} as never);
    renderPage();

    await screen.findByText('Мастерская Анны');
    fireEvent.change(screen.getByPlaceholderText(/повторная подача/), {
      target: { value: 'Новая заметка' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить заметку' }));
    await waitFor(() => expect(noteMock).toHaveBeenCalledWith('s1', 'Новая заметка'));

    fireEvent.change(screen.getByDisplayValue('Приостановить'), {
      target: { value: 'REINSTATE' },
    });
    fireEvent.change(screen.getByPlaceholderText('Видна только команде'), {
      target: { value: 'проверка пройдена' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Применить' }));
    await waitFor(() =>
      expect(decideMock).toHaveBeenCalledWith('s1', {
        action: 'REINSTATE',
        internalReason: 'проверка пройдена',
      }),
    );
  });
});

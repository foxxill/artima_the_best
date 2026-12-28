import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { getShop } from '../../api/shops';
import type { PublicShop } from '../../api/types';
import { ShopPage } from './ShopPage';

vi.mock('../../api/shops', () => ({ getShop: vi.fn() }));

vi.mock('../community/FollowButton', () => ({
  FollowButton: () => null,
}));

// Список товаров бренда в этих тестах не нужен: проверяем состояние витрины.
vi.mock('../catalog/queries', () => ({
  useProductList: () => ({
    data: { pages: [{ items: [], nextCursor: null }] },
    isPending: false,
    error: null,
    hasNextPage: false,
    isFetchingNextPage: false,
    fetchNextPage: vi.fn(),
  }),
}));

const getShopMock = vi.mocked(getShop);

function shop(overrides: Partial<PublicShop> = {}): PublicShop {
  return {
    id: 'shop-1',
    slug: 'anna',
    name: 'Мастерская Анны',
    description: null,
    story: null,
    specialization: null,
    productionInfo: null,
    productionTerms: null,
    websiteUrl: null,
    coverUrl: null,
    socialLinks: [],
    city: 'Москва',
    logoUrl: null,
    returnPolicy: null,
    shippingPriceMinor: 0,
    pickupAvailable: true,
    vacation: null,
    acceptingOrders: true,
    ...overrides,
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/shops/anna']}>
        <Routes>
          <Route path="/shops/:shopSlug" element={<ShopPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ShopPage', () => {
  beforeEach(() => {
    getShopMock.mockReset();
  });

  it('показывает плашку отпуска и скрытую покупку (BRD-13)', async () => {
    getShopMock.mockResolvedValue(
      shop({
        vacation: {
          state: 'ACTIVE',
          from: '2026-06-10T00:00:00.000Z',
          to: '2026-06-20T00:00:00.000Z',
          mode: 'HIDE_BUY',
          message: 'Вернёмся 20 июня',
          hidesBuy: true,
        },
        acceptingOrders: false,
      }),
    );
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Мастерская Анны' })).toBeInTheDocument();
    expect(screen.getByText(/Бренд в отпуске/)).toBeInTheDocument();
    expect(screen.getByText('Оформление заказов временно недоступно.')).toBeInTheDocument();
    expect(screen.getByText('Вернёмся 20 июня')).toBeInTheDocument();
  });

  it('приостановленный бренд показывает SYS-10', async () => {
    getShopMock.mockRejectedValue(
      new ApiError(410, 'SHOP_SUSPENDED', 'Бренд временно не принимает заказы', {
        shopId: 'shop-1',
        slug: 'anna',
        name: 'Мастерская Анны',
      }),
    );
    renderPage();

    expect(
      await screen.findByRole('heading', { name: 'Бренд временно не принимает заказы' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/«Мастерская Анны»/)).toBeInTheDocument();
  });

  it('без отпуска витрина работает как обычно', async () => {
    getShopMock.mockResolvedValue(shop());
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Мастерская Анны' })).toBeInTheDocument();
    expect(screen.queryByText(/Бренд в отпуске/)).not.toBeInTheDocument();
    expect(screen.queryByText('Бренд не принимает новые заказы')).not.toBeInTheDocument();
  });

  it('запрошенное закрытие показывает блокировку новых заказов', async () => {
    getShopMock.mockResolvedValue(shop({ acceptingOrders: false }));
    renderPage();

    expect(await screen.findByText('Бренд не принимает новые заказы')).toBeInTheDocument();
  });
});
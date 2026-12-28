import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getBrandSpace } from '../../api/brands';
import { ApiError } from '../../api/client';
import type { BrandSpaceView, ShopBlockView } from '../../api/types';
import { BrandSpacePage } from './BrandSpacePage';

vi.mock('../../api/brands', () => ({ getBrandSpace: vi.fn() }));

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

const getSpaceMock = vi.mocked(getBrandSpace);

function block(overrides: Partial<ShopBlockView> = {}): ShopBlockView {
  return {
    id: 'block-1',
    type: 'STORY',
    position: 0,
    title: null,
    body: 'История мастерской',
    media: [],
    content: null,
    isPublished: true,
    ...overrides,
  };
}

function space(overrides: Partial<BrandSpaceView> = {}): BrandSpaceView {
  return {
    id: 'shop-1',
    slug: 'anna',
    name: 'Мастерская Анны',
    description: null,
    story: null,
    specialization: 'Керамика ручной работы',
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
    blocks: [],
    brand: { verified: true, country: 'Россия', seller: null },
    ...overrides,
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/b/anna']}>
        <Routes>
          <Route path="/b/:brand" element={<BrandSpacePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('BrandSpacePage', () => {
  beforeEach(() => {
    getSpaceMock.mockReset();
  });

  it('показывает блоки, значок проверки и ссылки на «О бренде» и условия', async () => {
    getSpaceMock.mockResolvedValue(
      space({
        blocks: [
          block({ id: 'b1', type: 'STORY', title: 'Как всё началось' }),
          block({
            id: 'b2',
            type: 'LINKS',
            position: 1,
            title: 'Где нас найти',
            body: null,
            content: { links: [{ url: 'https://brand.example.com', label: 'Сайт бренда' }] },
          }),
        ],
      }),
    );
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Мастерская Анны' })).toBeInTheDocument();
    expect(screen.getByText('Бренд проверен ARTIMA')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Как всё началось' })).toBeInTheDocument();
    expect(screen.getByText('История мастерской')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Сайт бренда' })).toHaveAttribute(
      'href',
      'https://brand.example.com',
    );
    expect(screen.getByText('внешняя ссылка')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'О бренде и процессе →' })).toHaveAttribute(
      'href',
      '/b/anna/about',
    );
    expect(
      screen.getByRole('link', { name: 'Условия бренда: доставка, возврат, производство →' }),
    ).toHaveAttribute('href', '/b/anna/terms');
  });

  it('показывает плашку отпуска и скрытую покупку (BRD-13)', async () => {
    getSpaceMock.mockResolvedValue(
      space({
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
    getSpaceMock.mockRejectedValue(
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

  it('неизвестный бренд — системная страница 404', async () => {
    getSpaceMock.mockRejectedValue(new ApiError(404, 'SHOP_NOT_FOUND', 'Бренд не найден'));
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Бренд не найден' })).toBeInTheDocument();
  });

  it('без отпуска витрина работает как обычно', async () => {
    getSpaceMock.mockResolvedValue(space());
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Мастерская Анны' })).toBeInTheDocument();
    expect(screen.queryByText(/Бренд в отпуске/)).not.toBeInTheDocument();
    expect(screen.queryByText('Бренд не принимает новые заказы')).not.toBeInTheDocument();
  });

  it('запрошенное закрытие показывает блокировку новых заказов', async () => {
    getSpaceMock.mockResolvedValue(space({ acceptingOrders: false }));
    renderPage();

    expect(await screen.findByText('Бренд не принимает новые заказы')).toBeInTheDocument();
  });
});

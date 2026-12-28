import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getBrandAbout } from '../../api/brands';
import { ApiError } from '../../api/client';
import type { BrandAboutView, PublicShop, ShopBlockView } from '../../api/types';
import { BrandAboutPage } from './BrandAboutPage';

vi.mock('../../api/brands', () => ({ getBrandAbout: vi.fn() }));

const getAboutMock = vi.mocked(getBrandAbout);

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

function block(overrides: Partial<ShopBlockView> = {}): ShopBlockView {
  return {
    id: 'block-1',
    type: 'PROCESS',
    position: 0,
    title: 'Процесс',
    body: 'Обжиг при 1200 градусах',
    media: [],
    content: null,
    isPublished: true,
    ...overrides,
  };
}

function aboutView(blocks: readonly ShopBlockView[]): BrandAboutView {
  return {
    shop: shop(),
    blocks,
    brand: { verified: true, country: 'Россия', seller: null },
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/b/anna/about']}>
        <Routes>
          <Route path="/b/:brand/about" element={<BrandAboutPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('BrandAboutPage', () => {
  beforeEach(() => {
    getAboutMock.mockReset();
  });

  it('показывает блоки процесса и помечает внешние ссылки (BRD-07)', async () => {
    getAboutMock.mockResolvedValue(
      aboutView([
        block(),
        block({
          id: 'b2',
          type: 'LINKS',
          position: 1,
          title: 'Где нас найти',
          body: null,
          content: { links: [{ url: 'https://brand.example.com', label: 'Портфолио' }] },
        }),
      ]),
    );
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Мастерская Анны' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Процесс' })).toBeInTheDocument();
    expect(screen.getByText('Обжиг при 1200 градусах')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Портфолио' })).toHaveAttribute(
      'href',
      'https://brand.example.com',
    );
    expect(screen.getByText('внешняя ссылка')).toBeInTheDocument();
    expect(
      screen.getByText(/Покупки вне ARTIMA платформой не поддерживаются/),
    ).toBeInTheDocument();
  });

  it('без блоков объясняет, что бренд ещё не рассказал о себе', async () => {
    getAboutMock.mockResolvedValue(aboutView([]));
    renderPage();

    expect(
      await screen.findByText('Бренд ещё не рассказал о себе — загляните в его товары.'),
    ).toBeInTheDocument();
  });

  it('приостановленный бренд показывает SYS-10', async () => {
    getAboutMock.mockRejectedValue(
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
  });
});

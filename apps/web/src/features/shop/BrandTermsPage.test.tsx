import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getBrandTerms } from '../../api/brands';
import { ApiError } from '../../api/client';
import type { BrandTermsView, PublicShop } from '../../api/types';
import { BrandTermsPage } from './BrandTermsPage';

vi.mock('../../api/brands', () => ({ getBrandTerms: vi.fn() }));

const getTermsMock = vi.mocked(getBrandTerms);

function shop(overrides: Partial<PublicShop> = {}): PublicShop {
  return {
    id: 'shop-1',
    slug: 'anna',
    name: 'Мастерская Анны',
    description: null,
    story: null,
    specialization: null,
    productionInfo: 'Ткём на ручном станке',
    productionTerms: 'Изготовление 5–7 дней',
    websiteUrl: null,
    coverUrl: null,
    socialLinks: [],
    city: 'Москва',
    logoUrl: null,
    returnPolicy: 'Возврат 14 дней',
    shippingPriceMinor: 45_000,
    pickupAvailable: true,
    vacation: null,
    acceptingOrders: true,
    ...overrides,
  };
}

function termsView(overrides: Partial<BrandTermsView> = {}): BrandTermsView {
  const data = shop();
  return {
    shop: data,
    brand: { verified: true, country: 'Россия', seller: null },
    terms: {
      shippingPriceMinor: data.shippingPriceMinor,
      pickupAvailable: data.pickupAvailable,
      returnPolicy: data.returnPolicy,
      productionTerms: data.productionTerms,
      productionInfo: data.productionInfo,
      legal: { entityType: 'IP', registrationData: 'ИНН 123456789012', country: 'Россия' },
    },
    ...overrides,
  };
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/b/anna/terms']}>
        <Routes>
          <Route path="/b/:brand/terms" element={<BrandTermsPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getTermsMock.mockReset();
});

describe('BrandTermsPage', () => {
  it('показывает доставку, возврат, производство и юрлицо продавца', async () => {
    getTermsMock.mockResolvedValue(termsView());
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Мастерская Анны' })).toBeInTheDocument();
    expect(screen.getByText('Возврат 14 дней')).toBeInTheDocument();
    expect(screen.getByText('Изготовление 5–7 дней')).toBeInTheDocument();
    expect(screen.getByText(/450/)).toBeInTheDocument();
    expect(screen.getByText(/Продавец: ИП · ИНН 123456789012/)).toBeInTheDocument();
    expect(screen.getByText('Бренд проверен ARTIMA')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '← К товарам бренда' })).toHaveAttribute(
      'href',
      '/b/anna',
    );
  });

  it('пустые условия объясняются, а не прячутся', async () => {
    const view = termsView();
    getTermsMock.mockResolvedValue({
      ...view,
      terms: { ...view.terms, returnPolicy: null, productionTerms: null, legal: null },
    });
    renderPage();

    expect(await screen.findByText('Бренд не заполнил условия возврата.')).toBeInTheDocument();
    expect(screen.getByText('Юридические данные продавца не заполнены.')).toBeInTheDocument();
  });

  it('неизвестный бренд — системная страница 404', async () => {
    getTermsMock.mockRejectedValue(new ApiError(404, 'SHOP_NOT_FOUND', 'Бренд не найден'));
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Бренд не найден' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Все бренды →' })).toHaveAttribute('href', '/brands');
  });

  it('приостановленный бренд показывает SYS-10', async () => {
    getTermsMock.mockRejectedValue(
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

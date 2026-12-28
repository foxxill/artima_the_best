import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { listBrandDirectory } from '../../api/brands';
import type { BrandDirectoryItem, PublicShop } from '../../api/types';
import { BrandsPage } from './BrandsPage';

vi.mock('../../api/brands', () => ({ listBrandDirectory: vi.fn() }));

const listMock = vi.mocked(listBrandDirectory);

const shop: PublicShop = {
  id: 's1',
  slug: 'keramika-u-morya',
  name: 'Керамика у моря',
  description: null,
  story: null,
  specialization: 'Керамика ручной работы',
  productionInfo: null,
  productionTerms: null,
  websiteUrl: null,
  coverUrl: null,
  socialLinks: [],
  city: 'Санкт-Петербург',
  logoUrl: null,
  returnPolicy: null,
  shippingPriceMinor: 0,
  pickupAvailable: true,
  vacation: null,
  acceptingOrders: true,
};

const item: BrandDirectoryItem = {
  shop,
  verified: true,
  categories: [{ slug: 'dom', name: 'Дом и интерьер' }],
  showcase: [
    {
      id: 'p1',
      slug: 'vaza',
      title: 'Ваза',
      priceFromMinor: 120_000,
      imageUrl: 'https://example.com/vaza.webp',
    },
  ],
  isNew: true,
  approvedAt: '2026-01-01T00:00:00.000Z',
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <BrandsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('BrandsPage (PUB-07, CAT-15)', () => {
  it('показывает бренды A–Z с категориями, мини-витриной и ведёт на витрину', async () => {
    listMock.mockResolvedValue({
      items: [item],
      total: 1,
      facets: {
        cities: [{ city: 'Санкт-Петербург', count: 1 }],
        categories: [{ slug: 'dom', name: 'Дом и интерьер', count: 1 }],
      },
    });
    renderPage();

    expect(await screen.findByText('Керамика у моря')).toBeInTheDocument();
    expect(screen.getByText('Керамика ручной работы')).toBeInTheDocument();
    expect(screen.getByText('Дом и интерьер')).toBeInTheDocument();
    expect(screen.getByText('Бренд проверен ARTIMA')).toBeInTheDocument();
    expect(screen.getByText('Новый бренд')).toBeInTheDocument();
    expect(screen.getByText('Брендов: 1')).toBeInTheDocument();
    const brandLinks = screen.getAllByRole('link', { name: /Керамика у моря/ });
    expect(brandLinks.length).toBeGreaterThan(0);
    expect(brandLinks[0]).toHaveAttribute('href', '/b/keramika-u-morya');
    expect(screen.getByRole('link', { name: /Ваза/ })).toHaveAttribute('href', '/p/vaza-p1');
  });

  it('пустая выдача показывает подсказку', async () => {
    listMock.mockResolvedValue({
      items: [],
      total: 0,
      facets: { cities: [], categories: [] },
    });
    renderPage();

    expect(await screen.findByText(/По этим фильтрам брендов нет/)).toBeInTheDocument();
  });
});

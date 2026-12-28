import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { listNewBrands } from '../../api/brands';
import type { BrandDirectoryItem, PublicShop } from '../../api/types';
import { NewBrandsPage } from './NewBrandsPage';

vi.mock('../../api/brands', () => ({ listNewBrands: vi.fn() }));

const listMock = vi.mocked(listNewBrands);

const shop: PublicShop = {
  id: 's1',
  slug: 'novaya-keramika',
  name: 'Новая керамика',
  description: null,
  story: null,
  specialization: 'Керамика',
  productionInfo: null,
  productionTerms: null,
  websiteUrl: null,
  coverUrl: null,
  socialLinks: [],
  city: 'Тверь',
  logoUrl: null,
  returnPolicy: null,
  shippingPriceMinor: 0,
  pickupAvailable: true,
  vacation: null,
  acceptingOrders: true,
};

const item: BrandDirectoryItem = {
  shop,
  verified: false,
  categories: [],
  showcase: [],
  isNew: true,
  approvedAt: '2026-01-01T00:00:00.000Z',
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <NewBrandsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('NewBrandsPage (PUB-14, CAT-14)', () => {
  it('показывает новые бренды с мини-витринами', async () => {
    listMock.mockResolvedValue({ items: [item] });
    renderPage();

    expect(await screen.findByText('Новая керамика')).toBeInTheDocument();
    expect(screen.getByText('Новый бренд')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Новая керамика/ })[0]).toHaveAttribute(
      'href',
      '/b/novaya-keramika',
    );
  });

  it('пустой список ведёт в директорию брендов', async () => {
    listMock.mockResolvedValue({ items: [] });
    renderPage();

    expect(await screen.findByText(/Новых брендов пока нет/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Все бренды/ })).toHaveAttribute('href', '/brands');
  });
});

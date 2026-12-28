import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { listShops } from '../../api/shops';
import type { PublicShop } from '../../api/types';
import { BrandsPage } from './BrandsPage';

vi.mock('../../api/shops', () => ({ listShops: vi.fn() }));

const listShopsMock = vi.mocked(listShops);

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

describe('BrandsPage', () => {
  it('показывает бренды и ведёт на витрину', async () => {
    listShopsMock.mockResolvedValue([shop]);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <BrandsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Керамика у моря')).toBeInTheDocument();
    expect(screen.getByText('Керамика ручной работы')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Керамика у моря/ })).toHaveAttribute(
      'href',
      '/shops/keramika-u-morya',
    );
  });
});

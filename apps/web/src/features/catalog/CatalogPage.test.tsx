import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listCategories, listProducts } from '../../api/catalog';
import { searchProducts } from '../../api/search';
import type { ProductListItem } from '../../api/types';
import type { SearchItem } from '../../api/search-types';
import { CatalogPage } from './CatalogPage';

vi.mock('../../api/catalog', () => ({
  listCategories: vi.fn(),
  listProducts: vi.fn(),
}));

vi.mock('../../api/search', () => ({
  searchProducts: vi.fn(),
}));

vi.mock('../../api/auth', () => ({
  getMe: vi.fn(async () => null),
  devLogin: vi.fn(),
  logout: vi.fn(),
}));

const listCategoriesMock = vi.mocked(listCategories);
const listProductsMock = vi.mocked(listProducts);
const searchProductsMock = vi.mocked(searchProducts);

const found: SearchItem = {
  id: 'p1',
  slug: 'pled',
  title: 'Плед крупной вязки',
  shopId: 's1',
  shopSlug: 'anna',
  shopName: 'Мастерская Анны',
  priceFromMinor: 450_000,
  imageUrls: [],
  publishedAt: '2026-01-01T00:00:00.000Z',
  score: 0.91,
};

const listed: ProductListItem = {
  id: 'p2',
  slug: 'pled-catalog',
  title: 'Плед из каталога',
  shopId: 's1',
  shopSlug: 'anna',
  shopName: 'Мастерская Анны',
  priceFromMinor: 100_000,
  imageUrls: [],
  publishedAt: '2026-01-01T00:00:00.000Z',
};

function renderPage(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <CatalogPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listCategoriesMock.mockResolvedValue([]);
  listProductsMock.mockResolvedValue({ items: [], nextCursor: null });
  searchProductsMock.mockResolvedValue({ items: [], degraded: false });
});

describe('CatalogPage в режиме поиска', () => {
  it('показывает результаты и плашку degraded, листинг не запрашивается', async () => {
    searchProductsMock.mockResolvedValue({ items: [found], degraded: true });

    renderPage('/?q=плед');

    expect(await screen.findByText('Плед крупной вязки')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('AI-поиск недоступен');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Результаты поиска: «плед»',
    );
    expect(searchProductsMock).toHaveBeenCalledWith(expect.objectContaining({ q: 'плед' }));
    expect(listProductsMock).not.toHaveBeenCalled();
  });

  it('без q показывает каталог и не вызывает поиск', async () => {
    listProductsMock.mockResolvedValue({ items: [listed], nextCursor: null });

    renderPage('/');

    expect(await screen.findByText('Плед из каталога')).toBeInTheDocument();
    expect(listProductsMock).toHaveBeenCalled();
    expect(searchProductsMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});

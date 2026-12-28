import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { searchProducts } from '../../api/search';
import type { SearchItem } from '../../api/search-types';
import { SearchPage } from './SearchPage';

vi.mock('../../api/search', () => ({
  searchProducts: vi.fn(),
  getSimilarProducts: vi.fn(),
}));

vi.mock('../../api/auth', () => ({
  getMe: vi.fn(async () => null),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
}));

vi.mock('../../api/community', () => ({
  listFavorites: vi.fn(async () => []),
  addFavorite: vi.fn(async () => undefined),
  removeFavorite: vi.fn(async () => undefined),
  getFollows: vi.fn(async () => ({ shops: [], newProducts: [] })),
  followShop: vi.fn(async () => undefined),
  unfollowShop: vi.fn(async () => undefined),
}));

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

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <SearchPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  searchProductsMock.mockResolvedValue({ items: [], degraded: false });
});

describe('SearchPage', () => {
  it('показывает результаты, заголовок с запросом и плашку degraded', async () => {
    searchProductsMock.mockResolvedValue({ items: [found], degraded: true });

    renderAt('/search?q=плед');

    expect(await screen.findByText('Плед крупной вязки')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Результаты: «плед»');
    expect(screen.getByRole('status')).toHaveTextContent('AI-поиск недоступен');
    expect(searchProductsMock).toHaveBeenCalledWith(expect.objectContaining({ q: 'плед' }));
    expect(screen.getByRole('link', { name: /Плед крупной вязки/ })).toHaveAttribute(
      'href',
      '/p/pled-p1',
    );
  });

  it('пустая выдача сообщает, что ничего не нашлось', async () => {
    renderAt('/search?q=абракадабра');

    expect(await screen.findByText(/ничего не нашлось/)).toBeInTheDocument();
  });

  it('без q показывает подсказку и не обращается к поиску', () => {
    renderAt('/search');

    expect(screen.getByRole('heading', { level: 1, name: 'Поиск по витрине' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Все категории →' })).toHaveAttribute(
      'href',
      '/categories',
    );
    expect(searchProductsMock).not.toHaveBeenCalled();
  });
});
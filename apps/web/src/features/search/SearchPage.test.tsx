import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { searchProducts } from '../../api/search';
import type { SearchItem, SearchResponse } from '../../api/search-types';
import { SearchPage } from './SearchPage';

vi.mock('../../api/search', () => ({
  searchProducts: vi.fn(),
  getSimilarProducts: vi.fn(),
  getSearchMeta: vi.fn(),
  getSearchSuggest: vi.fn(),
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

function response(overrides: Partial<SearchResponse> = {}): SearchResponse {
  return {
    items: [],
    degraded: false,
    meta: { raw: '', normalized: '', intent: 'PRODUCT', confidence: 0, chips: [] },
    sections: { brands: [], collections: [], materials: [] },
    ...overrides,
  };
}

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
  searchProductsMock.mockResolvedValue(response());
});

describe('SearchPage', () => {
  it('показывает результаты, заголовок с запросом и плашку degraded', async () => {
    searchProductsMock.mockResolvedValue(response({ items: [found], degraded: true }));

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

  it('показывает чипы AI и передаёт skip из адреса', async () => {
    searchProductsMock.mockResolvedValue(
      response({
        items: [found],
        meta: {
          raw: 'синяя керамическая ваза до 100',
          normalized: 'синяя керамика ваза до 100',
          intent: 'PRODUCT',
          confidence: 0.94,
          chips: [
            {
              kind: 'PRICE',
              code: 'price',
              name: 'Цена',
              values: [{ slug: 'max', value: 'до 100 ₽' }],
              confidence: 0.9,
            },
            {
              kind: 'ATTRIBUTE',
              code: 'color',
              name: 'Цвет',
              values: [{ slug: 'sinij', value: 'Синий' }],
              confidence: 0.95,
            },
          ],
        },
      }),
    );

    renderAt('/search?q=ваза&skip=price');

    expect(await screen.findByText('AI понял так:')).toBeInTheDocument();
    expect(screen.getByText('Цвет: Синий')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Убрать фильтр Цвет: Синий' })).toBeInTheDocument();
    expect(searchProductsMock).toHaveBeenCalledWith(
      expect.objectContaining({ q: 'ваза', skip: ['price'] }),
    );
  });

  it('показывает секции «Бренды» и «Подборки и материалы»', async () => {
    searchProductsMock.mockResolvedValue(
      response({
        items: [found],
        sections: {
          brands: [
            { slug: 'anna', name: 'Мастерская Анны', city: 'Пермь', verified: true, isNew: false },
          ],
          collections: [{ slug: 'keramika-sezona', title: 'Керамика сезона', coverUrl: null }],
          materials: [{ code: 'material', slug: 'keramika', value: 'Керамика', productCount: 3 }],
        },
      }),
    );

    renderAt('/search?q=керамика');

    expect(await screen.findByRole('heading', { name: 'Бренды' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Мастерская Анны · проверен' })).toHaveAttribute(
      'href',
      '/b/anna',
    );
    expect(screen.getByRole('heading', { name: 'Подборки и материалы' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Керамика сезона' })).toHaveAttribute(
      'href',
      '/selects/keramika-sezona',
    );
    expect(screen.getByRole('link', { name: /Керамика · 3/ })).toHaveAttribute(
      'href',
      '/search?q=%D0%9A%D0%B5%D1%80%D0%B0%D0%BC%D0%B8%D0%BA%D0%B0',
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
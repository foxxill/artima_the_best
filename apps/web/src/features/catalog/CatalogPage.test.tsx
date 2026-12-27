import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listCategories, listProducts } from '../../api/catalog';
import { searchProducts } from '../../api/search';
import type { SearchItem } from '../../api/search-types';
import type { Category, ProductListItem } from '../../api/types';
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

const listCategoriesMock = vi.mocked(listCategories);
const listProductsMock = vi.mocked(listProducts);
const searchProductsMock = vi.mocked(searchProducts);

const tree: Category[] = [
  {
    id: 'c1',
    parentId: null,
    slug: 'odezhda',
    name: 'Одежда и аксессуары',
    path: '/odezhda/',
    depth: 0,
    position: 0,
    isActive: true,
    seoTitle: null,
    seoDescription: null,
    heroText: null,
    children: [
      {
        id: 'c2',
        parentId: 'c1',
        slug: 'futbolki-i-hudi',
        name: 'Футболки и худи',
        path: '/odezhda/futbolki-i-hudi/',
        depth: 1,
        position: 0,
        isActive: true,
        seoTitle: null,
        seoDescription: null,
        heroText: null,
        children: [],
      },
    ],
  },
  {
    id: 'c3',
    parentId: null,
    slug: 'personalizaciya',
    name: 'Кастомизируемые и персонализированные товары',
    path: '/personalizaciya/',
    depth: 0,
    position: 1,
    isActive: true,
    seoTitle: null,
    seoDescription: null,
    heroText: null,
    children: [],
  },
];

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
  leadTimeDays: null,
  tags: [],
  category: { slug: 'odezhda', name: 'Одежда и аксессуары' },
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
  listCategoriesMock.mockResolvedValue(tree);
  listProductsMock.mockResolvedValue({ items: [], nextCursor: null });
  searchProductsMock.mockResolvedValue({ items: [], degraded: false });
});

describe('CatalogPage', () => {
  it('в поиске показывает результаты и плашку degraded, листинг не запрашивается', async () => {
    searchProductsMock.mockResolvedValue({ items: [found], degraded: true });

    renderPage('/catalog?q=плед');

    expect(await screen.findByText('Плед крупной вязки')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('AI-поиск недоступен');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Результаты: «плед»');
    expect(searchProductsMock).toHaveBeenCalledWith(expect.objectContaining({ q: 'плед' }));
    expect(listProductsMock).not.toHaveBeenCalled();
  });

  it('без q показывает листинг, поиск не вызывается', async () => {
    listProductsMock.mockResolvedValue({ items: [listed], nextCursor: null });

    renderPage('/catalog');

    expect(await screen.findByText('Плед из каталога')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Свежее' })).toBeInTheDocument();
    expect(listProductsMock).toHaveBeenCalledWith(
      expect.objectContaining({ tags: [], sort: 'new', limit: 16 }),
    );
    expect(searchProductsMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('категория из рейла меняет запрос и заголовок', async () => {
    const user = userEvent.setup();
    renderPage('/catalog');

    const chip = await screen.findByRole('button', { name: 'Одежда' });
    expect(chip).toHaveAttribute('title', 'Одежда и аксессуары');
    await user.click(chip);

    await waitFor(() =>
      expect(listProductsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ category: 'odezhda' }),
      ),
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Одежда и аксессуары' }),
    ).toBeInTheDocument();
  });

  it('в рейле показывает короткие подписи верхних групп', async () => {
    renderPage('/catalog');

    const chip = await screen.findByRole('button', { name: 'Кастом и персонализация' });
    expect(chip).toHaveAttribute('title', 'Кастомизируемые и персонализированные товары');
  });

  it('чип коллекции добавляет тег в запрос', async () => {
    const user = userEvent.setup();
    renderPage('/catalog');

    await user.click(await screen.findByRole('button', { name: 'Лимит' }));

    await waitFor(() =>
      expect(listProductsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ tags: ['лимит'] }),
      ),
    );
  });

  it('сортировка по цене уходит в запрос', async () => {
    const user = userEvent.setup();
    renderPage('/catalog');

    await user.selectOptions(await screen.findByLabelText('Сортировка'), 'price_asc');

    await waitFor(() =>
      expect(listProductsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: 'price_asc' }),
      ),
    );
  });
});

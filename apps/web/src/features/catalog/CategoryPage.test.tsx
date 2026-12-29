import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listCategories, listListings } from '../../api/catalog';
import type { Category } from '../../api/types';
import { CategoryPage } from './CategoryPage';

vi.mock('../../api/catalog', () => ({
  listCategories: vi.fn(),
  listListings: vi.fn(),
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
const listListingsMock = vi.mocked(listListings);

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
];

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/c/:category" element={<CategoryPage />} />
          <Route path="/c/:category/:sub" element={<CategoryPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listCategoriesMock.mockResolvedValue(tree);
  listListingsMock.mockResolvedValue({
    items: [],
    nextCursor: null,
    total: 0,
    facets: {
      categories: [],
      brands: [],
      cities: [],
      availability: [],
      leadDays: [],
      attributes: [],
    },
  });
});

describe('CategoryPage', () => {
  it('корневая категория: заголовок, хлебные крошки и запрос листинга', async () => {
    renderAt('/c/odezhda');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Одежда и аксессуары' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Хлебные крошки' })).toBeInTheDocument();
    expect(listListingsMock).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'odezhda' }),
    );
  });

  it('подкатегория по каноническому адресу /c/{category}/{sub}', async () => {
    renderAt('/c/odezhda/futbolki-i-hudi');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Футболки и худи' }),
    ).toBeInTheDocument();
    expect(listListingsMock).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'odezhda', sub: 'futbolki-i-hudi' }),
    );
  });

  it('slug подкатегории без корня заменяется каноническим адресом', async () => {
    renderAt('/c/futbolki-i-hudi');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Футболки и худи' }),
    ).toBeInTheDocument();
    expect(listListingsMock).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'odezhda', sub: 'futbolki-i-hudi' }),
    );
  });

  it('неизвестная категория — системная страница 404', async () => {
    renderAt('/c/nope');

    expect(
      await screen.findByRole('heading', { name: 'Категория не найдена' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Все категории →' })).toHaveAttribute(
      'href',
      '/categories',
    );
    expect(listListingsMock).not.toHaveBeenCalled();
  });

  it('canonical раздела без фильтров, страница индексируется', async () => {
    renderAt('/c/odezhda');

    await screen.findByRole('heading', { level: 1, name: 'Одежда и аксессуары' });

    expect(document.title).toBe('Одежда и аксессуары — ARTIMA');
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      `${window.location.origin}/c/odezhda`,
    );
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
  });

  it('дубль с фильтром и сортировкой закрыт noindex, canonical ведёт на раздел', async () => {
    renderAt('/c/odezhda?sort=price_asc&minRub=1000');

    await screen.findByRole('heading', { level: 1, name: 'Одежда и аксессуары' });

    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      `${window.location.origin}/c/odezhda`,
    );
    expect(
      document.head.querySelector('meta[name="robots"]')?.getAttribute('content'),
    ).toBe('noindex, follow');
  });

  it('SEO-поля категории из админки идут в title и description', async () => {
    listCategoriesMock.mockResolvedValue([
      {
        ...(tree[0] as Category),
        seoTitle: 'Одежда ручной работы',
        seoDescription: 'Авторская одежда и аксессуары от независимых брендов.',
      },
    ]);
    renderAt('/c/odezhda');

    await screen.findByRole('heading', { level: 1, name: 'Одежда и аксессуары' });

    expect(document.title).toBe('Одежда ручной работы — ARTIMA');
    expect(
      document.head.querySelector('meta[name="description"]')?.getAttribute('content'),
    ).toBe('Авторская одежда и аксессуары от независимых брендов.');
  });
});
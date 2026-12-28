import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../../api/auth';
import { listCategories, listProducts } from '../../api/catalog';
import { listCollections } from '../../api/collections';
import type { Category, CollectionSummary, ProductListItem } from '../../api/types';
import { HomePage } from './HomePage';

vi.mock('../../api/auth', () => ({
  getMe: vi.fn(),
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

vi.mock('../../api/catalog', () => ({
  listCategories: vi.fn(),
  listProducts: vi.fn(),
  getProductCard: vi.fn(),
}));

vi.mock('../../api/recommendations', () => ({
  getRecommendations: vi.fn(),
}));

vi.mock('../../api/collections', () => ({
  listCollections: vi.fn(),
}));

const getMeMock = vi.mocked(getMe);
const listCategoriesMock = vi.mocked(listCategories);
const listProductsMock = vi.mocked(listProducts);
const listCollectionsMock = vi.mocked(listCollections);

const selects: CollectionSummary = {
  slug: 'limit',
  title: 'Лимит',
  description: 'Лимитированные серии и ручная работа',
  isSponsored: false,
  position: 0,
  publishedAt: '2026-01-01T00:00:00.000Z',
  curatorName: null,
  coverUrl: null,
  itemCount: 12,
};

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
    children: [],
  },
  {
    id: 'c2',
    parentId: null,
    slug: 'dom',
    name: 'Товары для дома и рабочего пространства',
    path: '/dom/',
    depth: 0,
    position: 1,
    isActive: true,
    seoTitle: null,
    seoDescription: null,
    heroText: null,
    children: [],
  },
];

const listed: ProductListItem = {
  id: 'p1',
  slug: 'pled',
  title: 'Плед крупной вязки',
  shopId: 's1',
  shopSlug: 'anna',
  shopName: 'Мастерская Анны',
  priceFromMinor: 450_000,
  imageUrls: ['/pled.jpg'],
  publishedAt: '2026-01-01T00:00:00.000Z',
  leadTimeDays: null,
  tags: [],
  category: { slug: 'dom', name: 'Товары для дома и рабочего пространства' },
};

function renderHome(path = '/') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/c/:category" element={<p>страница категории</p>} />
          <Route path="/search" element={<p>страница поиска</p>} />
          <Route path="/new" element={<p>страница новинок</p>} />
          <Route path="/login" element={<p>страница входа</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getMeMock.mockResolvedValue(null);
  listCategoriesMock.mockResolvedValue(tree);
  listProductsMock.mockResolvedValue({ items: [listed], nextCursor: null });
  listCollectionsMock.mockResolvedValue([selects]);
});

describe('HomePage', () => {
  it('показывает слоган, плитки категорий и блок «Новое»', async () => {
    renderHome();

    expect(
      screen.getByRole('heading', { level: 1, name: /NOT FOR EVERYONE\./ }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Дом и объекты' })).toHaveAttribute(
      'href',
      '/c/dom',
    );
    expect(screen.getByRole('link', { name: /Все категории/ })).toHaveAttribute(
      'href',
      '/categories',
    );
    expect(await screen.findByRole('heading', { name: 'NEW IN' })).toBeInTheDocument();
    expect(await screen.findByText('Плед крупной вязки')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Смотреть все новинки/ })).toHaveAttribute(
      'href',
      '/new',
    );
  });

  it('показывает баннеры подборок и приглашения брендам', async () => {
    renderHome();

    expect(await screen.findByRole('heading', { name: /ARTIMA SELECTS/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /JOIN ARTIMA/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Стать брендом/ })).toHaveAttribute('href', '/seller');
    expect(await screen.findByRole('link', { name: 'Лимит' })).toHaveAttribute(
      'href',
      '/selects/limit',
    );
    expect(screen.getByRole('link', { name: /Все подборки/ })).toHaveAttribute('href', '/selects');
  });

  it('без опубликованных подборок баннер ARTIMA SELECTS скрыт', async () => {
    listCollectionsMock.mockResolvedValue([]);
    renderHome();

    expect(await screen.findByRole('heading', { name: /JOIN ARTIMA/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /ARTIMA SELECTS/ })).not.toBeInTheDocument();
  });

  it('старые ссылки с параметрами перенаправляет на канонический адрес', async () => {
    renderHome('/?category=dom');

    expect(await screen.findByText('страница категории')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });

  it('старый поиск с параметром q уводит на /search', async () => {
    renderHome('/?q=плед');

    expect(await screen.findByText('страница поиска')).toBeInTheDocument();
  });

  it('гостя по кнопке «В корзину» отправляет на вход', async () => {
    renderHome();

    const buttons = await screen.findAllByRole('button', { name: 'В корзину' });
    const button = buttons[0];
    expect(button).toBeDefined();
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.setup().click(button as HTMLElement);

    expect(await screen.findByText('страница входа')).toBeInTheDocument();
  });
});

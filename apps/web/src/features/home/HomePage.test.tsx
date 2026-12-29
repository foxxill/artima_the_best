import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../../api/auth';
import { getProductCard, listCategories, listProducts } from '../../api/catalog';
import { getHome } from '../../api/home';
import type {
  BrandDirectoryItem,
  Category,
  CollectionSummary,
  HomeView,
  ProductListItem,
  PublicShop,
} from '../../api/types';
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

vi.mock('../../api/home', () => ({
  getHome: vi.fn(),
}));

vi.mock('../../api/cart', () => ({
  getCart: vi.fn(),
  addCartItem: vi.fn(async () => ({
    currency: 'RUB',
    items: [],
    groups: [],
    itemsTotalMinor: 0,
    hasUnavailable: false,
    ordersCount: 0,
    ordersWarning: null,
    changes: [],
    requiresPriceConfirmation: false,
  })),
  updateCartItemQty: vi.fn(),
  removeCartItem: vi.fn(),
  clearCart: vi.fn(),
  mergeCart: vi.fn(),
  confirmCartPrices: vi.fn(),
}));

const getMeMock = vi.mocked(getMe);
const listCategoriesMock = vi.mocked(listCategories);
const listProductsMock = vi.mocked(listProducts);
const getHomeMock = vi.mocked(getHome);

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

const brandShop: PublicShop = {
  id: 's1',
  slug: 'anna',
  name: 'Мастерская Анны',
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

const brandItem: BrandDirectoryItem = {
  shop: brandShop,
  verified: true,
  categories: [],
  showcase: [],
  isNew: true,
  approvedAt: '2026-01-01T00:00:00.000Z',
};

function homeView(overrides: Partial<HomeView> = {}): HomeView {
  return {
    slots: [],
    fallback: {
      newProducts: [listed],
      newBrands: [brandItem],
      collections: [selects],
    },
    ...overrides,
  };
}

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
  localStorage.clear();
  getMeMock.mockResolvedValue(null);
  listCategoriesMock.mockResolvedValue(tree);
  listProductsMock.mockResolvedValue({ items: [listed], nextCursor: null });
  getHomeMock.mockResolvedValue(homeView());
});

describe('HomePage', () => {
  it('показывает слоган, плитки категорий и фолбэк: новинки, новые бренды, подборки', async () => {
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
    expect(await screen.findByRole('heading', { name: 'NEW NAMES' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Все новые бренды/ })).toHaveAttribute(
      'href',
      '/new-brands',
    );
    expect(await screen.findByRole('heading', { name: /ARTIMA SELECTS/ })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Лимит' })).toHaveAttribute(
      'href',
      '/selects/limit',
    );
    expect(screen.getByRole('heading', { name: /JOIN ARTIMA/ })).toBeInTheDocument();
  });

  it('слоты редакции идут в заданном порядке и заменяют фолбэк', async () => {
    getHomeMock.mockResolvedValue(
      homeView({
        slots: [
          {
            id: 's1',
            position: 0,
            source: 'EDITORIAL',
            title: 'Выбор недели',
            startsAt: null,
            endsAt: null,
            target: { type: 'COLLECTION', collection: selects },
          },
          {
            id: 's2',
            position: 1,
            source: 'EDITORIAL',
            title: null,
            startsAt: null,
            endsAt: null,
            target: { type: 'PRODUCT', product: listed },
          },
          {
            id: 's3',
            position: 2,
            source: 'EDITORIAL',
            title: null,
            startsAt: null,
            endsAt: null,
            target: { type: 'BRAND', brand: brandShop },
          },
          {
            id: 's4',
            position: 3,
            source: 'EDITORIAL',
            title: null,
            startsAt: null,
            endsAt: null,
            target: { type: 'CATEGORY', category: { slug: 'dom', name: 'Дом и объекты' } },
          },
        ],
      }),
    );
    renderHome();

    await screen.findByRole('heading', { name: 'Выбор недели' });
    const headings = screen.getAllByRole('heading', { level: 2 });
    const texts = headings.map((heading) => heading.textContent ?? '');
    const expected = ['Выбор недели', 'Товар недели', 'Мастерская Анны', 'Дом и объекты'];
    const positions = expected.map((name) => texts.indexOf(name));
    expect(positions.every((index) => index >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((left, right) => left - right));
    expect(screen.queryByRole('heading', { name: 'NEW IN' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'NEW NAMES' })).not.toBeInTheDocument();
  });

  it('пустой слот не ломает страницу: остаются hero, категории и приглашение брендам', async () => {
    getHomeMock.mockResolvedValue(
      homeView({ fallback: { newProducts: [], newBrands: [], collections: [] } }),
    );
    renderHome();

    expect(
      screen.getByRole('heading', { level: 1, name: /NOT FOR EVERYONE\./ }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Дом и объекты' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: /JOIN ARTIMA/ })).toBeInTheDocument();
    expect(
      await screen.findByText(/Авторы ещё не опубликовали товары/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'NEW NAMES' })).not.toBeInTheDocument();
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

  it('гость по кнопке «В корзину» добавляет товар без входа (этап 6.1)', async () => {
    vi.mocked(getProductCard).mockResolvedValue({
      variants: [{ id: 'v1', availableQty: 1, isDefault: true }],
    } as never);
    renderHome();

    const buttons = await screen.findAllByRole('button', { name: 'В корзину' });
    const button = buttons[0];
    expect(button).toBeDefined();
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.setup().click(button as HTMLElement);

    expect(await screen.findByText('Добавлено ✓')).toBeInTheDocument();
    expect(screen.queryByText('страница входа')).not.toBeInTheDocument();
  });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../api/auth';
import { getCart } from '../api/cart';
import { listCategories, listListings } from '../api/catalog';
import { getNotifications } from '../api/notifications';
import { getSystemStatus } from '../api/system';
import type { Category, ListingPage } from '../api/types';
import { AppLayout } from './AppLayout';

vi.mock('../api/auth', () => ({
  getMe: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
}));

vi.mock('../api/cart', () => ({
  getCart: vi.fn(),
  addCartItem: vi.fn(),
  updateCartItemQty: vi.fn(),
  removeCartItem: vi.fn(),
  clearCart: vi.fn(),
  mergeCart: vi.fn(),
  confirmCartPrices: vi.fn(),
}));

vi.mock('../api/catalog', () => ({
  listCategories: vi.fn(),
  listListings: vi.fn(),
}));

vi.mock('../api/notifications', () => ({
  getNotifications: vi.fn(),
  markNotificationsSeen: vi.fn(),
  updateNotificationPreferences: vi.fn(),
}));

vi.mock('../api/system', () => ({
  getSystemStatus: vi.fn(),
}));

const getMeMock = vi.mocked(getMe);
const getCartMock = vi.mocked(getCart);
const listCategoriesMock = vi.mocked(listCategories);
const listListingsMock = vi.mocked(listListings);
const getNotificationsMock = vi.mocked(getNotifications);
const getSystemStatusMock = vi.mocked(getSystemStatus);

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
];

const emptyListing: ListingPage = {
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
};

function renderLayout(path = '/c/odezhda') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/c/:category" element={<p>страница раздела</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  getMeMock.mockResolvedValue(null);
  getCartMock.mockResolvedValue({
    currency: 'RUB',
    items: [],
    groups: [],
    itemsTotalMinor: 0,
    hasUnavailable: false,
    ordersCount: 0,
    ordersWarning: null,
    changes: [],
    requiresPriceConfirmation: false,
  });
  listCategoriesMock.mockResolvedValue(tree);
  listListingsMock.mockResolvedValue(emptyListing);
  getNotificationsMock.mockResolvedValue({
    items: [],
    unseenCount: 0,
    preferences: {
      newProduct: true,
      orderStatus: true,
      backInStock: true,
      newOrder: true,
    },
  });
  getSystemStatusMock.mockResolvedValue({
    flags: {},
    banner: null,
    maintenance: null,
    serverTime: '2026-01-01T00:00:00.000Z',
  });
});

describe('AppLayout: доступность каркаса (этап 4.7)', () => {
  it('skip-link — первая остановка Tab и ведёт к основному содержимому', async () => {
    renderLayout();

    const skip = screen.getByRole('link', { name: 'Перейти к содержимому' });
    expect(skip).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(await screen.findByText('страница раздела')).toBeInTheDocument();
  });

  it('земли (landmarks) размечены: шапка, навигации, основное, подвал', async () => {
    renderLayout();

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Основная навигация' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Категории' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Навигация в подвале' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    expect(await screen.findByRole('search')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Поиск товаров' })).toBeInTheDocument();
  });

  it('активный раздел в шапке помечен aria-current="page"', async () => {
    renderLayout('/c/odezhda');

    const link = await screen.findByRole('link', { name: 'Одежда' });
    expect(link).toHaveAttribute('aria-current', 'page');
    const mainNav = screen.getByRole('navigation', { name: 'Основная навигация' });
    expect(within(mainNav).getByRole('link', { name: 'Бренды' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('счётчик корзины озвучивается в подписи кнопки mini-cart', async () => {
    getCartMock.mockResolvedValue({
      currency: 'RUB',
      items: [
        {
          id: 'i1',
          productId: 'p1',
          variantId: 'v1',
          shopId: 's1',
          productSlug: 'pled',
          shopSlug: 'anna',
          shopName: 'Мастерская Анны',
          shopShippingPriceMinor: 0,
          shopPickupAvailable: true,
          leadTimeDays: null,
          shopReturnPolicy: null,
          title: 'Плед',
          variantTitle: 'Серый',
          priceMinorSnapshot: 100_000,
          priceMinorAdded: 100_000,
          priceMinorCurrent: 100_000,
          priceChanged: false,
          qty: 2,
          coverUrl: null,
          availableQty: 5,
          isAvailable: true,
          change: null,
        },
      ],
      groups: [],
      itemsTotalMinor: 200_000,
      hasUnavailable: false,
      ordersCount: 1,
      ordersWarning: null,
      changes: [],
      requiresPriceConfirmation: false,
    });
    getMeMock.mockResolvedValue({
      userId: 'u1',
      email: 'buyer@example.com',
      roles: ['BUYER'],
      status: 'ACTIVE',
      mfa: { enabled: false, required: false, recoveryCodesLeft: 0, requiredAt: null },
    });
    renderLayout();

    const button = await screen.findByRole('button', { name: 'Корзина: 2 товаров' });
    expect(button).toHaveAttribute('aria-haspopup', 'dialog');
  });
});

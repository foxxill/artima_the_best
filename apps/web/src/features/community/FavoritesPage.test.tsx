import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../../api/auth';
import { ApiError } from '../../api/client';
import { listFavorites } from '../../api/community';
import type { MeResponse, ProductListItem } from '../../api/types';
import { FavoritesPage } from './FavoritesPage';

vi.mock('../../api/auth', () => ({
  getMe: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
}));

vi.mock('../../api/community', () => ({
  listFavorites: vi.fn(),
  addFavorite: vi.fn(async () => undefined),
  removeFavorite: vi.fn(async () => undefined),
  getFollows: vi.fn(async () => ({ shops: [], newProducts: [] })),
  followShop: vi.fn(async () => undefined),
  unfollowShop: vi.fn(async () => undefined),
}));

vi.mock('../../api/catalog', () => ({
  getProductCard: vi.fn(),
  listCategories: vi.fn(),
  listProducts: vi.fn(),
}));

vi.mock('../../api/cart', () => ({
  getCart: vi.fn(),
  addCartItem: vi.fn(),
  updateCartItemQty: vi.fn(),
  removeCartItem: vi.fn(),
  clearCart: vi.fn(),
}));

const getMeMock = vi.mocked(getMe);
const listFavoritesMock = vi.mocked(listFavorites);

const user: MeResponse = {
  userId: 'u1',
  email: 'anna@example.com',
  roles: ['BUYER'],
  status: 'ACTIVE',
};

const item: ProductListItem = {
  id: 'p1',
  shopId: 's1',
  shopSlug: 'shum-i-bukvy',
  shopName: 'Шум и буквы',
  slug: 'hudi-tishe',
  title: 'Худи «Тише»',
  priceFromMinor: 690_000,
  imageUrls: [],
  publishedAt: '2026-01-01T00:00:00.000Z',
  leadTimeDays: null,
  tags: [],
  category: { slug: 'futbolki-i-hudi', name: 'Футболки и худи' },
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/favorites']}>
        <FavoritesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getMeMock.mockResolvedValue(user);
  listFavoritesMock.mockResolvedValue([]);
});

describe('FavoritesPage', () => {
  it('показывает избранные товары и ссылки личного кабинета', async () => {
    listFavoritesMock.mockResolvedValue([item]);
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Избранное' })).toBeInTheDocument();
    expect(screen.getByText('Худи «Тише»')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Худи «Тише»/ })).toHaveAttribute(
      'href',
      '/shops/shum-i-bukvy/products/hudi-tishe',
    );
    expect(screen.getByRole('link', { name: 'Подписки' })).toHaveAttribute('href', '/following');
    expect(screen.getByRole('button', { name: 'Убрать из избранного' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('без товаров предлагает перейти в каталог', async () => {
    renderPage();

    expect(await screen.findByText(/В избранном пока пусто/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Перейти в каталог →' })).toHaveAttribute(
      'href',
      '/catalog',
    );
  });

  it('показывает ошибку загрузки', async () => {
    listFavoritesMock.mockRejectedValue(new ApiError(401, 'UNAUTHENTICATED', 'Требуется вход'));
    renderPage();

    expect(await screen.findByRole('alert')).toHaveTextContent('Требуется вход');
  });
});

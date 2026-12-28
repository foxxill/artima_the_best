import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../../api/auth';
import { getFollows } from '../../api/community';
import type { MeResponse, ProductListItem, PublicShop } from '../../api/types';
import { AccountBrandsPage } from './AccountBrandsPage';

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
  getFollows: vi.fn(),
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
const getFollowsMock = vi.mocked(getFollows);

const user: MeResponse = {
  userId: 'u1',
  email: 'anna@example.com',
  roles: ['BUYER'],
  status: 'ACTIVE',
  mfa: { enabled: false, required: false, recoveryCodesLeft: 0, requiredAt: null },
};

const shop: PublicShop = {
  id: 's1',
  slug: 'shum-i-bukvy',
  name: 'Шум и буквы',
  description: null,
  story: null,
  specialization: null,
  productionInfo: null,
  productionTerms: null,
  websiteUrl: null,
  coverUrl: null,
  socialLinks: [],
  city: 'Москва',
  logoUrl: null,
  returnPolicy: null,
  shippingPriceMinor: 0,
  pickupAvailable: true,
  vacation: null,
  acceptingOrders: true,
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
      <MemoryRouter initialEntries={['/account/brands']}>
        <AccountBrandsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getMeMock.mockResolvedValue(user);
  getFollowsMock.mockResolvedValue({ shops: [], newProducts: [] });
});

describe('AccountBrandsPage', () => {
  it('показывает любимые бренды и их новинки', async () => {
    getFollowsMock.mockResolvedValue({ shops: [shop], newProducts: [item] });
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Любимые бренды' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Шум и буквы' })).toHaveAttribute(
      'href',
      '/shops/shum-i-bukvy',
    );
    expect(screen.getByRole('button', { name: 'Вы подписаны' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('heading', { name: 'Новинки брендов' })).toBeInTheDocument();
    expect(screen.getByText('Худи «Тише»')).toBeInTheDocument();
  });

  it('без подписок предлагает выбрать бренд', async () => {
    renderPage();

    expect(await screen.findByText(/не подписались ни на один бренд/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Выбрать бренд →' })).toHaveAttribute('href', '/brands');
  });

  it('бренд без новинок показывает пустую ленту', async () => {
    getFollowsMock.mockResolvedValue({ shops: [shop], newProducts: [] });
    renderPage();

    expect(await screen.findByText('Бренды пока не опубликовали новые товары.')).toBeInTheDocument();
  });
});

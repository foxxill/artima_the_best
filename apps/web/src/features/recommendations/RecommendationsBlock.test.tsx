import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../../api/auth';
import { getRecommendations } from '../../api/recommendations';
import type { SearchItem } from '../../api/search-types';
import type { MeResponse } from '../../api/types';
import { RecommendationsBlock } from './RecommendationsBlock';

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

vi.mock('../../api/recommendations', () => ({
  getRecommendations: vi.fn(),
}));

const getMeMock = vi.mocked(getMe);
const getRecommendationsMock = vi.mocked(getRecommendations);

const user: MeResponse = {
  userId: 'u1',
  email: 'anna@example.com',
  roles: ['BUYER'],
  status: 'ACTIVE',
  mfa: { enabled: false, required: false, recoveryCodesLeft: 0, requiredAt: null },
};

const item: SearchItem = {
  id: 'p1',
  slug: 'pled',
  title: 'Плед крупной вязки',
  shopId: 's1',
  shopSlug: 'anna',
  shopName: 'Мастерская Анны',
  priceFromMinor: 450_000,
  imageUrls: [],
  publishedAt: '2026-01-01T00:00:00.000Z',
  score: 0,
};

function renderBlock() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <RecommendationsBlock />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getMeMock.mockResolvedValue(user);
  getRecommendationsMock.mockResolvedValue({ items: [item], degraded: false });
});

describe('RecommendationsBlock', () => {
  it('для пользователя с историей показывает «Для вас»', async () => {
    renderBlock();

    expect(await screen.findByRole('heading', { name: 'Для вас' })).toBeInTheDocument();
    expect(await screen.findByText('Плед крупной вязки')).toBeInTheDocument();
  });

  it('при холодном старте показывает «Популярное»', async () => {
    getRecommendationsMock.mockResolvedValue({ items: [item], degraded: true });

    renderBlock();

    expect(await screen.findByRole('heading', { name: 'Популярное' })).toBeInTheDocument();
    expect(screen.getByText(/чаще покупают/)).toBeInTheDocument();
  });
});
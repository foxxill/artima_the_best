import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../../api/auth';
import { followShop, getFollows, unfollowShop } from '../../api/community';
import type { MeResponse, PublicShop } from '../../api/types';
import { FollowButton } from './FollowButton';

vi.mock('../../api/auth', () => ({
  getMe: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
}));

vi.mock('../../api/community', () => ({
  listFavorites: vi.fn(),
  addFavorite: vi.fn(),
  removeFavorite: vi.fn(),
  getFollows: vi.fn(),
  followShop: vi.fn(),
  unfollowShop: vi.fn(),
}));

const getMeMock = vi.mocked(getMe);
const getFollowsMock = vi.mocked(getFollows);
const followShopMock = vi.mocked(followShop);
const unfollowShopMock = vi.mocked(unfollowShop);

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

function renderButton() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/shops/shum-i-bukvy']}>
        <Routes>
          <Route path="/shops/:shopSlug" element={<FollowButton shopId="s1" />} />
          <Route path="/login" element={<p>страница входа</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { client, ...view };
}

async function clickEnabled(name: string) {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.setup().click(button);
}

beforeEach(() => {
  vi.clearAllMocks();
  getMeMock.mockResolvedValue(user);
  getFollowsMock.mockResolvedValue({ shops: [], newProducts: [] });
  followShopMock.mockResolvedValue(undefined);
  unfollowShopMock.mockResolvedValue(undefined);
});

describe('FollowButton', () => {
  it('гостя отправляет на вход и не подписывает', async () => {
    getMeMock.mockResolvedValue(null);
    renderButton();

    await clickEnabled('Подписаться');

    expect(await screen.findByText('страница входа')).toBeInTheDocument();
    expect(getFollowsMock).not.toHaveBeenCalled();
    expect(followShopMock).not.toHaveBeenCalled();
  });

  it('подписывает на бренд и показывает состояние подписки', async () => {
    getFollowsMock
      .mockResolvedValueOnce({ shops: [], newProducts: [] })
      .mockResolvedValueOnce({ shops: [shop], newProducts: [] });
    renderButton();

    await clickEnabled('Подписаться');

    await waitFor(() => expect(followShopMock).toHaveBeenCalledWith('s1'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Вы подписаны' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
  });

  it('после выхода не показывает подписку прежнего пользователя', async () => {
    getFollowsMock.mockResolvedValue({ shops: [shop], newProducts: [] });
    const { client } = renderButton();

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Вы подписаны' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );

    act(() => {
      client.setQueryData(['session'], null);
    });

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Подписаться' })).toHaveAttribute(
        'aria-pressed',
        'false',
      ),
    );
    expect(getFollowsMock).toHaveBeenCalledTimes(1);
  });

  it('отписывает от бренда по повторному нажатию', async () => {
    getFollowsMock
      .mockResolvedValueOnce({ shops: [shop], newProducts: [] })
      .mockResolvedValueOnce({ shops: [], newProducts: [] });
    renderButton();

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Вы подписаны' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
    await clickEnabled('Вы подписаны');

    await waitFor(() => expect(unfollowShopMock).toHaveBeenCalledWith('s1'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Подписаться' })).toHaveAttribute(
        'aria-pressed',
        'false',
      ),
    );
  });
});

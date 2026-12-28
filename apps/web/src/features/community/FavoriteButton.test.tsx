import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../../api/auth';
import { addFavorite, listFavorites, removeFavorite } from '../../api/community';
import type { MeResponse, ProductListItem } from '../../api/types';
import { FavoriteButton } from './FavoriteButton';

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
const listFavoritesMock = vi.mocked(listFavorites);
const addFavoriteMock = vi.mocked(addFavorite);
const removeFavoriteMock = vi.mocked(removeFavorite);

const user: MeResponse = {
  userId: 'u1',
  email: 'anna@example.com',
  roles: ['BUYER'],
  status: 'ACTIVE',
  mfa: { enabled: false, required: false, recoveryCodesLeft: 0, requiredAt: null },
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

function renderButton() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/catalog']}>
        <Routes>
          <Route path="/catalog" element={<FavoriteButton productId="p1" />} />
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
  return button;
}

beforeEach(() => {
  vi.clearAllMocks();
  getMeMock.mockResolvedValue(user);
  listFavoritesMock.mockResolvedValue([]);
  addFavoriteMock.mockResolvedValue(undefined);
  removeFavoriteMock.mockResolvedValue(undefined);
});

describe('FavoriteButton', () => {
  it('гостя отправляет на вход и не трогает избранное', async () => {
    getMeMock.mockResolvedValue(null);
    renderButton();

    await clickEnabled('В избранное');

    expect(await screen.findByText('страница входа')).toBeInTheDocument();
    expect(listFavoritesMock).not.toHaveBeenCalled();
    expect(addFavoriteMock).not.toHaveBeenCalled();
  });

  it('добавляет товар и после обновления списка показывает заполненное сердечко', async () => {
    listFavoritesMock.mockResolvedValueOnce([]).mockResolvedValueOnce([item]);
    renderButton();

    const button = await clickEnabled('В избранное');

    await waitFor(() => expect(addFavoriteMock).toHaveBeenCalledWith('p1'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Убрать из избранного' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
    expect(button).toBeInTheDocument();
  });

  it('после выхода не показывает избранное прежнего пользователя', async () => {
    listFavoritesMock.mockResolvedValue([item]);
    const { client } = renderButton();

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Убрать из избранного' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );

    // Кэш прежнего пользователя остаётся под его ключом, но гость его уже не видит.
    act(() => {
      client.setQueryData(['session'], null);
    });

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'В избранное' })).toHaveAttribute(
        'aria-pressed',
        'false',
      ),
    );
    expect(listFavoritesMock).toHaveBeenCalledTimes(1);
  });

  it('убирает уже отмеченный товар из избранного', async () => {
    listFavoritesMock.mockResolvedValueOnce([item]).mockResolvedValueOnce([]);
    renderButton();

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Убрать из избранного' })).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    );
    await clickEnabled('Убрать из избранного');

    await waitFor(() => expect(removeFavoriteMock).toHaveBeenCalledWith('p1'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'В избранное' })).toHaveAttribute(
        'aria-pressed',
        'false',
      ),
    );
  });
});

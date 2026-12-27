import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMe } from '../../api/auth';
import { getArchiveCard } from '../../api/catalog';
import { ApiError } from '../../api/client';
import { getSimilarProducts } from '../../api/search';
import type { ArchiveCard } from '../../api/types';
import { ArchivePage } from './ArchivePage';

vi.mock('../../api/catalog', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/catalog')>();
  return { ...actual, getArchiveCard: vi.fn() };
});

vi.mock('../../api/search', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/search')>();
  return { ...actual, getSimilarProducts: vi.fn() };
});

vi.mock('../../api/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/auth')>();
  return { ...actual, getMe: vi.fn() };
});

vi.mock('../../api/community', () => ({
  listFavorites: vi.fn(async () => []),
  addFavorite: vi.fn(async () => undefined),
  removeFavorite: vi.fn(async () => undefined),
  getFollows: vi.fn(async () => ({ shops: [], newProducts: [] })),
  followShop: vi.fn(async () => undefined),
  unfollowShop: vi.fn(async () => undefined),
}));

const getArchiveCardMock = vi.mocked(getArchiveCard);
const getSimilarProductsMock = vi.mocked(getSimilarProducts);
const getMeMock = vi.mocked(getMe);

const ID = '0193a5b2-0000-7000-8000-000000000001';

const card: ArchiveCard = {
  id: ID,
  slug: 'pled-krupnoy-vyazki',
  title: 'Плед крупной вязки',
  description: 'Тёплый плед ручной вязки',
  materials: ['шерсть'],
  imageUrls: ['https://cdn.example.com/pled-1.jpg'],
  priceFromMinor: 450_000,
  sold: true,
  archivePath: `/archive/pled-krupnoy-vyazki-${ID}`,
  category: { slug: 'tekstil', name: 'Текстиль' },
  shop: { id: 's1', slug: 'anna', name: 'Мастерская Анны', logoUrl: null },
};

function renderPage(path = `/archive/pled-krupnoy-vyazki-${ID}`) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/archive/:slugAndId" element={<ArchivePage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getArchiveCardMock.mockResolvedValue(card);
  getSimilarProductsMock.mockResolvedValue({ items: [] });
  getMeMock.mockResolvedValue(null);
});

describe('ArchivePage', () => {
  it('показывает «Продано», бренд с подпиской и похожие', async () => {
    renderPage();

    expect(await screen.findByText('Продано')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Плед крупной вязки' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Мастерская Анны' })).toHaveAttribute(
      'href',
      '/shops/anna',
    );
    expect(screen.getByRole('button', { name: 'Подписаться' })).toBeInTheDocument();
    expect(await screen.findByText('Похожих товаров пока нет.')).toBeInTheDocument();
    expect(getArchiveCardMock).toHaveBeenCalledWith(ID);
  });

  it('ручной архив без продаж — «Больше не продаётся»', async () => {
    getArchiveCardMock.mockResolvedValue({ ...card, sold: false });
    renderPage();

    expect(await screen.findByText('Больше не продаётся')).toBeInTheDocument();
  });

  it('неактивный бренд не показывается', async () => {
    getArchiveCardMock.mockResolvedValue({ ...card, shop: null });
    renderPage();

    await screen.findByText('Продано');
    expect(screen.queryByRole('link', { name: 'Мастерская Анны' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Подписаться' })).not.toBeInTheDocument();
  });

  it('404 показывает «страница не найдена»', async () => {
    getArchiveCardMock.mockRejectedValue(
      new ApiError(404, 'PRODUCT_NOT_FOUND', 'Товар не найден'),
    );
    renderPage();

    expect(await screen.findByText(/Архивная страница не найдена/)).toBeInTheDocument();
  });

  it('адрес без UUID не ходит в API', async () => {
    renderPage('/archive/pled-krupnoy-vyazki');

    expect(await screen.findByText(/Архивная страница не найдена/)).toBeInTheDocument();
    expect(getArchiveCardMock).not.toHaveBeenCalled();
  });
});

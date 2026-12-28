import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listCategories, listProducts } from '../../api/catalog';
import { ApiError } from '../../api/client';
import type { Category, ProductListItem } from '../../api/types';
import { CatalogPage, type CatalogPageProps } from './CatalogPage';

vi.mock('../../api/catalog', () => ({
  listCategories: vi.fn(),
  listProducts: vi.fn(),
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
const listProductsMock = vi.mocked(listProducts);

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
  {
    id: 'c3',
    parentId: null,
    slug: 'personalizaciya',
    name: 'Кастомизируемые и персонализированные товары',
    path: '/personalizaciya/',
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
  id: 'p2',
  slug: 'pled-catalog',
  title: 'Плед из каталога',
  shopId: 's1',
  shopSlug: 'anna',
  shopName: 'Мастерская Анны',
  priceFromMinor: 100_000,
  imageUrls: [],
  publishedAt: '2026-01-01T00:00:00.000Z',
  leadTimeDays: null,
  tags: [],
  category: { slug: 'odezhda', name: 'Одежда и аксессуары' },
};

function renderPage(props: CatalogPageProps, path = '/new', placeholder = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/new" element={<CatalogPage {...props} />} />
          <Route
            path="/c/:category"
            element={placeholder ? <p>страница категории</p> : <CatalogPage {...props} />}
          />
          <Route path="/tag/:tag" element={<CatalogPage {...props} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listCategoriesMock.mockResolvedValue(tree);
  listProductsMock.mockResolvedValue({ items: [], nextCursor: null });
});

describe('CatalogPage', () => {
  it('без категории показывает листинг с заголовком страницы', async () => {
    listProductsMock.mockResolvedValue({ items: [listed], nextCursor: null });

    renderPage({ title: 'Новинки' });

    expect(await screen.findByText('Плед из каталога')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Новинки' })).toBeInTheDocument();
    expect(listProductsMock).toHaveBeenCalledWith(
      expect.objectContaining({ tags: [], sort: 'new', limit: 16 }),
    );
  });

  it('категория из адреса уходит в запрос листинга', async () => {
    renderPage({ category: 'odezhda', title: 'Одежда и аксессуары' }, '/c/odezhda');

    await waitFor(() =>
      expect(listProductsMock).toHaveBeenCalledWith(expect.objectContaining({ category: 'odezhda' })),
    );
    expect(
      screen.getByRole('heading', { level: 1, name: 'Одежда и аксессуары' }),
    ).toBeInTheDocument();
  });

  it('метка страницы /tag добавляется к тегам запроса', async () => {
    renderPage({ tag: 'лимит', title: '#лимит', showTagChips: false }, '/tag/лимит');

    await waitFor(() =>
      expect(listProductsMock).toHaveBeenCalledWith(expect.objectContaining({ tags: ['лимит'] })),
    );
    expect(screen.queryByRole('button', { name: 'Лимит' })).not.toBeInTheDocument();
  });

  it('рейл разделов уводит на канонический адрес категории /c/{slug}', async () => {
    const user = userEvent.setup();
    renderPage({ title: 'Новинки' }, '/new', true);

    const chip = await screen.findByRole('button', { name: 'Одежда' });
    expect(chip).toHaveAttribute('title', 'Одежда и аксессуары');
    await user.click(chip);

    expect(await screen.findByText('страница категории')).toBeInTheDocument();
    expect(listProductsMock).not.toHaveBeenCalledWith(
      expect.objectContaining({ category: 'odezhda' }),
    );
  });

  it('в рейле показывает короткие подписи верхних групп', async () => {
    renderPage({ title: 'Новинки' });

    const chip = await screen.findByRole('button', { name: 'Кастом и персонализация' });
    expect(chip).toHaveAttribute('title', 'Кастомизируемые и персонализированные товары');
  });

  it('чип коллекции добавляет тег в запрос', async () => {
    const user = userEvent.setup();
    renderPage({ title: 'Новинки' });

    await user.click(await screen.findByRole('button', { name: 'Лимит' }));

    await waitFor(() =>
      expect(listProductsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ tags: ['лимит'] }),
      ),
    );
  });

  it('сортировка по цене уходит в запрос', async () => {
    const user = userEvent.setup();
    renderPage({ title: 'Новинки' });

    await user.selectOptions(await screen.findByLabelText('Сортировка'), 'price_asc');

    await waitFor(() =>
      expect(listProductsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: 'price_asc' }),
      ),
    );
  });

  it('сбой листинга показывает системный экран 500 с повтором', async () => {
    listProductsMock.mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'Сбой'));

    renderPage({ title: 'Новинки' });

    expect(await screen.findByRole('heading', { name: 'Что-то сломалось' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
  });

  it('пустая выдача показывает пустое состояние', async () => {
    renderPage({ title: 'Новинки' });

    expect(await screen.findByText(/Здесь пока тихо/)).toBeInTheDocument();
  });
});
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listCategories, listListings } from '../../api/catalog';
import { ApiError } from '../../api/client';
import type { Category, ListingPage as ListingPageBody, ProductListItem } from '../../api/types';
import { CatalogPage, type CatalogPageProps } from './CatalogPage';

vi.mock('../../api/catalog', () => ({
  listCategories: vi.fn(),
  listListings: vi.fn(),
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
const listListingsMock = vi.mocked(listListings);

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

function page(overrides: Partial<ListingPageBody> = {}): ListingPageBody {
  return {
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
    ...overrides,
  };
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function renderPage(props: CatalogPageProps, path = '/new', placeholder = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <LocationProbe />
        <Routes>
          <Route path="/new" element={<CatalogPage {...props} />} />
          <Route
            path="/c/:category"
            element={placeholder ? <p>страница категории</p> : <CatalogPage {...props} />}
          />
          <Route path="/c/:category/:sub" element={<CatalogPage {...props} />} />
          <Route path="/tag/:tag" element={<CatalogPage {...props} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listCategoriesMock.mockResolvedValue(tree);
  listListingsMock.mockResolvedValue(page());
});

describe('ListingPage (этап 4.2)', () => {
  it('без категории показывает листинг с заголовком и сортировкой «Рекомендуем»', async () => {
    listListingsMock.mockResolvedValue(page({ items: [listed], total: 1 }));

    renderPage({ title: 'Новинки' });

    expect(await screen.findByText('Плед из каталога')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Новинки' })).toBeInTheDocument();
    expect(listListingsMock).toHaveBeenCalledWith(
      expect.objectContaining({ sort: 'recommended', limit: 16 }),
    );
    expect(screen.getByText('1 товар')).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText('Как формируется «Рекомендуем»')).toBeInTheDocument();
  });

  it('категория и подкатегория из адреса уходят в запрос', async () => {
    renderPage(
      { category: 'odezhda', sub: 'futbolki-i-hudi', title: 'Футболки и худи' },
      '/c/odezhda/futbolki-i-hudi',
    );

    await waitFor(() =>
      expect(listListingsMock).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'odezhda', sub: 'futbolki-i-hudi' }),
      ),
    );
  });

  it('метка страницы /tag добавляется к тегам запроса', async () => {
    renderPage({ tag: 'лимит', title: '#лимит', showTagChips: false }, '/tag/лимит');

    await waitFor(() =>
      expect(listListingsMock).toHaveBeenCalledWith(expect.objectContaining({ tags: ['лимит'] })),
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
    expect(screen.getByTestId('location')).toHaveTextContent('/c/odezhda');
  });

  it('чип коллекции добавляет тег в адрес и запрос', async () => {
    const user = userEvent.setup();
    renderPage({ title: 'Новинки' });

    await user.click(await screen.findByRole('button', { name: 'Лимит' }));

    await waitFor(() =>
      expect(listListingsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ tags: ['лимит'] }),
      ),
    );
    expect(screen.getByTestId('location')).toHaveTextContent('tags=%D0%BB%D0%B8%D0%BC%D0%B8%D1%82');
  });

  it('сортировка уходит в адрес и запрос', async () => {
    const user = userEvent.setup();
    renderPage({ title: 'Новинки' });

    await user.selectOptions(await screen.findByLabelText('Сортировка'), 'price_asc');

    await waitFor(() =>
      expect(listListingsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: 'price_asc' }),
      ),
    );
    expect(screen.getByTestId('location')).toHaveTextContent('sort=price_asc');
  });


  it('фильтры из адреса воспроизводятся в запросе и чипах', async () => {
    listListingsMock.mockResolvedValue(
      page({
        items: [listed],
        total: 1,
        facets: {
          categories: [],
          brands: [{ slug: 'anna', name: 'Мастерская Анны', city: 'Пермь', count: 1 }],
          cities: [{ city: 'Пермь', count: 1 }],
          availability: [{ mode: 'IN_STOCK', count: 1 }],
          leadDays: [{ maxDays: 7, count: 1 }],
          attributes: [
            {
              code: 'material',
              name: 'Материал',
              type: 'MULTISELECT',
              options: [{ slug: 'hlopok', name: 'Хлопок', count: 1 }],
            },
          ],
        },
      }),
    );

    renderPage(
      { title: 'Новинки' },
      '/new?brand=anna&availability=IN_STOCK&maxLeadDays=7&attr%5Bmaterial%5D=hlopok&minRub=1000',
    );

    await waitFor(() =>
      expect(listListingsMock).toHaveBeenCalledWith(
        expect.objectContaining({
          brand: 'anna',
          availability: ['IN_STOCK'],
          maxLeadDays: 7,
          attributes: { material: ['hlopok'] },
          minPriceMinor: 100_000,
        }),
      ),
    );
    expect(await screen.findByRole('button', { name: /Мастерская Анны/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Хлопок/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /в течение 7 дней/ })).toBeInTheDocument();
  });

  it('удаление чипа убирает фильтр из адреса и запроса', async () => {
    const user = userEvent.setup();
    renderPage({ title: 'Новинки' }, '/new?brand=anna&availability=IN_STOCK');

    await waitFor(() =>
      expect(listListingsMock).toHaveBeenCalledWith(expect.objectContaining({ brand: 'anna' })),
    );
    await user.click(await screen.findByRole('button', { name: /В наличии/ }));

    await waitFor(() =>
      expect(listListingsMock).toHaveBeenLastCalledWith(
        expect.not.objectContaining({ availability: ['IN_STOCK'] }),
      ),
    );
    expect(screen.getByTestId('location')).not.toHaveTextContent('availability');
  });

  it('панель фильтров применяет бренд, наличие и характеристику', async () => {
    const user = userEvent.setup();
    listListingsMock.mockResolvedValue(
      page({
        items: [listed],
        total: 1,
        facets: {
          categories: [],
          brands: [{ slug: 'anna', name: 'Мастерская Анны', city: 'Пермь', count: 1 }],
          cities: [{ city: 'Пермь', count: 1 }],
          availability: [{ mode: 'IN_STOCK', count: 1 }],
          leadDays: [{ maxDays: 7, count: 1 }],
          attributes: [
            {
              code: 'material',
              name: 'Материал',
              type: 'MULTISELECT',
              options: [{ slug: 'hlopok', name: 'Хлопок', count: 1 }],
            },
          ],
        },
      }),
    );

    renderPage({ title: 'Новинки' });

    await screen.findByRole('option', { name: /Мастерская Анны/ });
    await user.selectOptions(screen.getByLabelText('Бренд'), 'anna');
    await user.click(screen.getByRole('checkbox', { name: /В наличии/ }));
    await user.click(screen.getByRole('checkbox', { name: /Хлопок/ }));
    await user.click(screen.getByRole('button', { name: 'Применить' }));

    await waitFor(() =>
      expect(listListingsMock).toHaveBeenLastCalledWith(
        expect.objectContaining({
          brand: 'anna',
          availability: ['IN_STOCK'],
          attributes: { material: ['hlopok'] },
        }),
      ),
    );
  });

  it('пустая выдача с фильтрами подсказывает, что ослабить (CAT-06)', async () => {
    const user = userEvent.setup();
    renderPage({ title: 'Новинки' }, '/new?brand=anna');

    expect(await screen.findByText('Ничего не нашлось.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'спросите ARTIMA AI' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Убрать «бренд «anna»»' }));

    await waitFor(() =>
      expect(listListingsMock).toHaveBeenLastCalledWith(
        expect.not.objectContaining({ brand: 'anna' }),
      ),
    );
  });

  it('сбой листинга показывает системный экран 500 с повтором', async () => {
    listListingsMock.mockRejectedValueOnce(new ApiError(500, 'INTERNAL_ERROR', 'Сбой'));

    renderPage({ title: 'Новинки' });

    expect(await screen.findByRole('heading', { name: 'Что-то сломалось' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Повторить' })).toBeInTheDocument();
  });
});


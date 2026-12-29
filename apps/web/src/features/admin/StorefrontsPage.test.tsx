import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listBrandDirectory } from '../../api/brands';
import { listAdminCollections } from '../../api/collections';
import { getAdminStorefront, saveAdminStorefront } from '../../api/home';
import type { AdminStorefront, Category } from '../../api/types';
import { useCategories } from '../catalog/queries';
import { useSearchProducts } from '../search/queries';
import { StorefrontsPage } from './StorefrontsPage';

vi.mock('../../api/home', () => ({
  getAdminStorefront: vi.fn(),
  saveAdminStorefront: vi.fn(),
}));
vi.mock('../../api/collections', () => ({ listAdminCollections: vi.fn() }));
vi.mock('../../api/brands', () => ({ listBrandDirectory: vi.fn() }));
vi.mock('../search/queries', () => ({ useSearchProducts: vi.fn() }));
vi.mock('../catalog/queries', () => ({ useCategories: vi.fn() }));

const getMock = vi.mocked(getAdminStorefront);
const saveMock = vi.mocked(saveAdminStorefront);
const collectionsMock = vi.mocked(listAdminCollections);
const brandsMock = vi.mocked(listBrandDirectory);
const searchMock = vi.mocked(useSearchProducts);
const categoriesMock = vi.mocked(useCategories);

const storefront: AdminStorefront = {
  place: 'HOME',
  categorySlug: null,
  slots: [
    {
      id: 'slot-1',
      position: 0,
      source: 'EDITORIAL',
      targetType: 'COLLECTION',
      targetId: 'col-1',
      targetTitle: 'Лимит',
      title: 'Выбор недели',
      startsAt: null,
      endsAt: null,
      isActive: true,
    },
    {
      id: 'slot-2',
      position: 1,
      source: 'EDITORIAL',
      targetType: 'PRODUCT',
      targetId: 'p1',
      targetTitle: 'Плед крупной вязки',
      title: null,
      startsAt: null,
      endsAt: null,
      isActive: true,
    },
  ],
};

const tree: Category[] = [
  {
    id: 'c1',
    parentId: null,
    slug: 'dom',
    name: 'Дом и объекты',
    path: '/dom/',
    depth: 0,
    position: 0,
    isActive: true,
    seoTitle: null,
    seoDescription: null,
    heroText: null,
    children: [],
  },
];

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <StorefrontsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getMock.mockResolvedValue(storefront);
  saveMock.mockResolvedValue(storefront);
  collectionsMock.mockResolvedValue([
    {
      id: 'col-1',
      slug: 'limit',
      title: 'Лимит',
      description: '',
      status: 'PUBLISHED',
      isSponsored: false,
      position: 0,
      publishedAt: '2026-01-01T00:00:00.000Z',
      curatorName: null,
      itemIds: [],
      items: [],
    },
  ]);
  brandsMock.mockResolvedValue({
    items: [],
    total: 0,
    facets: { cities: [], categories: [] },
  });
  searchMock.mockReturnValue({
    isPending: false,
    error: null,
    data: { items: [], degraded: false },
  } as unknown as ReturnType<typeof useSearchProducts>);
  categoriesMock.mockReturnValue({
    data: tree,
  } as unknown as ReturnType<typeof useCategories>);
});

describe('StorefrontsPage (ADM-27)', () => {
  it('показывает слоты главной с названиями, заголовком и периодом', async () => {
    renderPage();

    expect(await screen.findByText('Плед крупной вязки')).toBeInTheDocument();
    expect(screen.getAllByText('Лимит').length).toBeGreaterThan(0);
    expect(screen.getByText('Выбор недели')).toBeInTheDocument();
    expect(screen.getAllByText('Без ограничения по периоду')).toHaveLength(2);
  });

  it('меняет порядок слотов и сохраняет витрину', async () => {
    renderPage();
    await screen.findByText('Плед крупной вязки');

    fireEvent.click(screen.getAllByRole('button', { name: 'Ниже' })[0] as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить витрину' }));

    await waitFor(() =>
      expect(saveMock).toHaveBeenCalledWith('HOME', undefined, [
        {
          source: 'EDITORIAL',
          targetType: 'PRODUCT',
          targetId: 'p1',
          title: null,
          startsAt: null,
          endsAt: null,
        },
        {
          source: 'EDITORIAL',
          targetType: 'COLLECTION',
          targetId: 'col-1',
          title: 'Выбор недели',
          startsAt: null,
          endsAt: null,
        },
      ]),
    );
  });

  it('убирает слот из списка', async () => {
    renderPage();
    await screen.findByText('Плед крупной вязки');

    fireEvent.click(screen.getAllByRole('button', { name: 'Убрать' })[0] as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить витрину' }));

    await waitFor(() =>
      expect(saveMock).toHaveBeenCalledWith('HOME', undefined, [
        {
          source: 'EDITORIAL',
          targetType: 'PRODUCT',
          targetId: 'p1',
          title: null,
          startsAt: null,
          endsAt: null,
        },
      ]),
    );
  });

  it('добавляет новый слот подборки в конец списка', async () => {
    renderPage();
    await screen.findByText('Плед крупной вязки');

    fireEvent.change(screen.getByLabelText('Подборка'), { target: { value: 'col-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить слот' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить витрину' }));

    await waitFor(() => {
      const call = saveMock.mock.calls[0];
      const slots = call?.[2] ?? [];
      expect(slots).toHaveLength(3);
      expect(slots[2]).toMatchObject({ targetType: 'COLLECTION', targetId: 'col-1' });
    });
  });
});

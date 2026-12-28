import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createCollection,
  listAdminCollections,
  publishCollection,
  replaceCollectionItems,
  unpublishCollection,
} from '../../api/collections';
import type { AdminCollection } from '../../api/types';
import { useSearchProducts } from '../search/queries';
import { CollectionsPage } from './CollectionsPage';

vi.mock('../../api/collections', () => ({
  listAdminCollections: vi.fn(),
  createCollection: vi.fn(),
  updateCollection: vi.fn(),
  replaceCollectionItems: vi.fn(),
  publishCollection: vi.fn(),
  unpublishCollection: vi.fn(),
}));

vi.mock('../search/queries', () => ({ useSearchProducts: vi.fn() }));

const listMock = vi.mocked(listAdminCollections);
const createMock = vi.mocked(createCollection);
const publishMock = vi.mocked(publishCollection);
const unpublishMock = vi.mocked(unpublishCollection);
const itemsMock = vi.mocked(replaceCollectionItems);
const searchMock = vi.mocked(useSearchProducts);

const draft: AdminCollection = {
  id: 'col-1',
  slug: 'limit',
  title: 'Лимит',
  description: 'Лимитированные серии',
  status: 'DRAFT',
  isSponsored: false,
  position: 0,
  publishedAt: null,
  curatorName: null,
  itemIds: [],
  items: [],
};

const published: AdminCollection = {
  ...draft,
  status: 'PUBLISHED',
  publishedAt: '2026-01-02T00:00:00.000Z',
};

interface SearchStubItem {
  readonly id: string;
  readonly title: string;
  readonly shopName: string;
  readonly priceFromMinor: number;
}

const found: SearchStubItem = {
  id: 'p1',
  title: 'Плед крупной вязки',
  shopName: 'Бренд Анны',
  priceFromMinor: 450_000,
};

function searchResult(items: readonly SearchStubItem[] = [found]) {
  return {
    isPending: false,
    error: null,
    data: { items, degraded: false },
  } as unknown as ReturnType<typeof useSearchProducts>;
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <CollectionsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listMock.mockResolvedValue([draft]);
  createMock.mockResolvedValue(draft);
  publishMock.mockResolvedValue(published);
  unpublishMock.mockResolvedValue(draft);
  itemsMock.mockResolvedValue({ ...draft, itemIds: ['p1'] });
  searchMock.mockReturnValue(searchResult());
});

describe('CollectionsPage', () => {
  it('создаёт черновик подборки из формы без ручного адреса', async () => {
    listMock.mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('Подборок ещё нет — создайте первую.')).toBeInTheDocument();

    expect(screen.queryByLabelText(/Адрес/i)).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Лимит'), { target: { value: 'Лимит' } });
    fireEvent.change(screen.getByPlaceholderText('Лимитированные серии и ручная работа'), {
      target: { value: 'Лимитированные серии' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Создать черновик' }));

    await waitFor(() =>
      expect(createMock).toHaveBeenCalledWith({
        title: 'Лимит',
        description: 'Лимитированные серии',
        curatorName: null,
        isSponsored: false,
      }),
    );
  });

  it('публикует черновик', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Редактировать' }));
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать' }));

    await waitFor(() => expect(publishMock).toHaveBeenCalledWith('col-1'));
  });

  it('снимает с публикации опубликованную подборку', async () => {
    listMock.mockResolvedValue([published]);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Редактировать' }));
    fireEvent.click(screen.getByRole('button', { name: 'Снять с публикации' }));

    await waitFor(() => expect(unpublishMock).toHaveBeenCalledWith('col-1'));
  });

  it('добавляет товар из поиска и сохраняет порядок', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Редактировать' }));

    fireEvent.change(screen.getByLabelText('Поиск товаров для подборки'), {
      target: { value: 'плед' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Найти' }));

    expect(await screen.findByText('Плед крупной вязки')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Добавить' }));

    expect(screen.getByText('Состав: 1 из 24')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить порядок' }));

    await waitFor(() => expect(itemsMock).toHaveBeenCalledWith('col-1', ['p1']));
  });
});
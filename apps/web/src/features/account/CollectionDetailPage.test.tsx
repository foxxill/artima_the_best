import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import type { ProductListItem, UserCollectionView } from '../../api/types';
import {
  deleteUserCollection,
  getUserCollection,
  removeProductFromUserCollection,
  updateUserCollection,
} from '../../api/user-collections';
import { AccountCollectionPage } from './CollectionDetailPage';

vi.mock('../../api/user-collections', () => ({
  listUserCollections: vi.fn(),
  getUserCollection: vi.fn(),
  createUserCollection: vi.fn(),
  updateUserCollection: vi.fn(),
  deleteUserCollection: vi.fn(),
  replaceUserCollectionItems: vi.fn(),
  addProductToUserCollection: vi.fn(),
  removeProductFromUserCollection: vi.fn(),
}));

const getMock = vi.mocked(getUserCollection);
const updateMock = vi.mocked(updateUserCollection);
const removeItemMock = vi.mocked(removeProductFromUserCollection);
const deleteMock = vi.mocked(deleteUserCollection);

function item(id: string, title: string): ProductListItem {
  return {
    id,
    shopId: 's1',
    shopSlug: 'brand',
    shopName: 'Бренд',
    slug: `product-${id}`,
    title,
    priceFromMinor: 100_000,
    imageUrls: [],
    publishedAt: '2026-01-01T00:00:00.000Z',
    leadTimeDays: null,
    tags: [],
    category: { slug: 'limit', name: 'Лимит' },
  };
}

const view: UserCollectionView = {
  id: 'c1',
  title: 'Идеи для подарков',
  description: 'На день рождения',
  items: [item('p1', 'Ваза'), item('p2', 'Свеча')],
  itemCount: 3,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/account/collections/c1']}>
        <Routes>
          <Route path="/account/collections/:id" element={<AccountCollectionPage />} />
          <Route path="/account/collections" element={<p>Список коллекций</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  getMock.mockResolvedValue(view);
  updateMock.mockResolvedValue({
    id: 'c1',
    title: 'Подарки',
    description: null,
    itemCount: 3,
    preview: [],
    createdAt: view.createdAt,
    updatedAt: view.updatedAt,
  });
  removeItemMock.mockResolvedValue(undefined);
  deleteMock.mockResolvedValue(undefined);
});

describe('AccountCollectionPage', () => {
  it('показывает название, описание, счётчик и товары', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Идеи для подарков' })).toBeInTheDocument();
    expect(screen.getByText('На день рождения')).toBeInTheDocument();
    expect(screen.getByText(/Товаров в коллекции: 3/)).toBeInTheDocument();
    expect(screen.getByText('Ваза')).toBeInTheDocument();
    expect(screen.getByText('Свеча')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Убрать' })).toHaveLength(2);
  });

  it('убирает товар из коллекции', async () => {
    renderPage();

    const buttons = await screen.findAllByRole('button', { name: 'Убрать' });
    fireEvent.click(buttons[0] as HTMLElement);

    await waitFor(() => expect(removeItemMock).toHaveBeenCalledWith('c1', 'p1'));
  });

  it('переименовывает коллекцию и очищает описание', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Переименовать' }));
    const titleInput = screen.getByLabelText('Название');
    fireEvent.change(titleInput, { target: { value: 'Подарки' } });
    fireEvent.change(screen.getByLabelText(/Описание/), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(updateMock).toHaveBeenCalledWith('c1', { title: 'Подарки', description: null }),
    );
  });

  it('удаляет коллекцию только после подтверждения', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Удалить коллекцию' }));
    expect(deleteMock).not.toHaveBeenCalled();

    // В диалоге та же подпись: подтверждающая кнопка — вторая.
    const confirmButtons = screen.getAllByRole('button', { name: 'Удалить коллекцию' });
    fireEvent.click(confirmButtons[confirmButtons.length - 1] as HTMLElement);
    await waitFor(() => expect(deleteMock).toHaveBeenCalledTimes(1));
  });

  it('несуществующая коллекция показывает пустое состояние', async () => {
    getMock.mockRejectedValue(new ApiError(404, 'USER_COLLECTION_NOT_FOUND', 'Не найдена'));
    renderPage();

    expect(await screen.findByText(/Коллекция не найдена/)).toBeInTheDocument();
  });
});

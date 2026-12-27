import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addProductToUserCollection,
  createUserCollection,
  listUserCollections,
  removeProductFromUserCollection,
} from '../../api/user-collections';
import type { UserCollectionSummary } from '../../api/types';
import { AddToCollectionButton } from './AddToCollectionButton';

const sessionMock = vi.hoisted(() => ({ data: { userId: 'u1' } as { userId: string } | null }));

vi.mock('../../app/session', () => ({
  useSession: () => ({ data: sessionMock.data }),
}));

vi.mock('../../api/user-collections', () => ({
  listUserCollections: vi.fn(),
  createUserCollection: vi.fn(),
  updateUserCollection: vi.fn(),
  deleteUserCollection: vi.fn(),
  replaceUserCollectionItems: vi.fn(),
  addProductToUserCollection: vi.fn(),
  removeProductFromUserCollection: vi.fn(),
}));

const listMock = vi.mocked(listUserCollections);
const createMock = vi.mocked(createUserCollection);
const addMock = vi.mocked(addProductToUserCollection);
const removeMock = vi.mocked(removeProductFromUserCollection);

const present: UserCollectionSummary = {
  id: 'c1',
  title: 'Идеи для подарков',
  description: null,
  itemCount: 1,
  preview: [],
  hasProduct: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const absent: UserCollectionSummary = {
  ...present,
  id: 'c2',
  title: 'Моя мастерская',
  itemCount: 0,
  hasProduct: false,
};

function renderButton() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/shops/brand/products/vase']}>
        <Routes>
          <Route path="/shops/:shopSlug/products/:productSlug" element={<AddToCollectionButton productId="p1" />} />
          <Route path="/login" element={<p>Вход</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionMock.data = { userId: 'u1' };
  listMock.mockResolvedValue([present, absent]);
  createMock.mockResolvedValue({ ...absent, id: 'c3', title: 'Новая' });
  addMock.mockResolvedValue(undefined);
  removeMock.mockResolvedValue(undefined);
});

describe('AddToCollectionButton', () => {
  it('поповер показывает подборки с отметкой «уже в коллекции»', async () => {
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: /В коллекцию/ }));

    const checkboxPresent = await screen.findByLabelText('Идеи для подарков');
    expect(checkboxPresent).toBeChecked();
    expect(screen.getByLabelText('Моя мастерская')).not.toBeChecked();
    expect(listMock).toHaveBeenCalledWith('p1');
  });

  it('переключает товар в подборке через идемпотентные PUT/DELETE', async () => {
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: /В коллекцию/ }));
    fireEvent.click(await screen.findByLabelText('Моя мастерская'));
    await waitFor(() => expect(addMock).toHaveBeenCalledWith('c2', 'p1'));

    fireEvent.click(screen.getByLabelText('Идеи для подарков'));
    await waitFor(() => expect(removeMock).toHaveBeenCalledWith('c1', 'p1'));
  });

  it('создаёт коллекцию и сразу добавляет в неё товар', async () => {
    listMock.mockResolvedValue([]);
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: /В коллекцию/ }));
    fireEvent.change(await screen.findByLabelText('Новая коллекция'), {
      target: { value: 'Новая' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Создать' }));

    await waitFor(() => expect(createMock).toHaveBeenCalledWith({ title: 'Новая' }));
    await waitFor(() => expect(addMock).toHaveBeenCalledWith('c3', 'p1'));
  });

  it('гость уходит на вход с возвратом на карточку', async () => {
    sessionMock.data = null;
    renderButton();

    fireEvent.click(screen.getByRole('button', { name: /В коллекцию/ }));

    expect(await screen.findByText('Вход')).toBeInTheDocument();
    expect(listMock).not.toHaveBeenCalled();
  });
});

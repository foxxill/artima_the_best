import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createUserCollection, listUserCollections } from '../../api/user-collections';
import type { ProductListItem, UserCollectionSummary } from '../../api/types';
import { AccountCollectionsPage } from './CollectionsPage';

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

function item(id: string, title: string): ProductListItem {
  return {
    id,
    shopId: 's1',
    shopSlug: 'brand',
    shopName: 'Бренд',
    slug: `product-${id}`,
    title,
    priceFromMinor: 100_000,
    imageUrls: ['https://example.com/a.webp'],
    publishedAt: '2026-01-01T00:00:00.000Z',
    leadTimeDays: null,
    tags: [],
    category: { slug: 'limit', name: 'Лимит' },
  };
}

const collection: UserCollectionSummary = {
  id: 'c1',
  title: 'Идеи для подарков',
  description: 'На день рождения',
  itemCount: 3,
  preview: [item('p1', 'Ваза'), item('p2', 'Свеча')],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AccountCollectionsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listMock.mockResolvedValue([collection]);
  createMock.mockResolvedValue({ ...collection, id: 'c2', title: 'Моя мастерская' });
});

describe('AccountCollectionsPage', () => {
  it('показывает коллекцию, счётчик и превью видимых товаров', async () => {
    renderPage();

    expect(await screen.findByText('Идеи для подарков')).toBeInTheDocument();
    expect(screen.getByText('3 товара')).toBeInTheDocument();
    expect(screen.getByText('На день рождения')).toBeInTheDocument();
    expect(screen.getByText('Ваза')).toBeInTheDocument();
    expect(screen.getByText('Свеча')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Идеи для подарков' })).toHaveAttribute(
      'href',
      '/account/collections/c1',
    );
  });

  it('пустой список показывает подсказку', async () => {
    listMock.mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText(/Коллекций пока нет/)).toBeInTheDocument();
  });

  it('создаёт коллекцию без описания, когда поле пустое', async () => {
    renderPage();

    fireEvent.change(await screen.findByLabelText('Название'), {
      target: { value: 'Моя мастерская' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Создать коллекцию' }));

    await waitFor(() => expect(createMock).toHaveBeenCalledTimes(1));
    expect(createMock.mock.calls[0]?.[0]).toEqual({
      title: 'Моя мастерская',
      description: null,
    });
  });

  it('не отправляет пустое название и показывает ошибку у поля', async () => {
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Создать коллекцию' }));

    expect(await screen.findByText('Название: от 1 до 80 символов')).toBeInTheDocument();
    expect(screen.getByLabelText('Название')).toHaveAttribute('aria-invalid', 'true');
    expect(createMock).not.toHaveBeenCalled();
  });
});

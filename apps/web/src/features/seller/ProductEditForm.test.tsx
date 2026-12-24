import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listCategories } from '../../api/catalog';
import { ApiError } from '../../api/client';
import { deleteMedia } from '../../api/media';
import { updateProduct } from '../../api/seller';
import type { Category, SellerProduct } from '../../api/types';
import { ProductEditForm } from './ProductEditForm';

vi.mock('../../api/catalog', () => ({
  listCategories: vi.fn(),
}));

vi.mock('../../api/media', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/media')>();
  return { ...actual, deleteMedia: vi.fn() };
});

vi.mock('../../api/seller', () => ({
  updateProduct: vi.fn(),
}));

const listCategoriesMock = vi.mocked(listCategories);
const deleteMediaMock = vi.mocked(deleteMedia);
const updateProductMock = vi.mocked(updateProduct);

const category: Category = {
  id: 'c1',
  parentId: null,
  slug: 'pledy',
  name: 'Пледы',
  path: '/dom/tekstil/pledy/',
  depth: 0,
  position: 0,
  children: [],
};

const secondCategory: Category = {
  id: 'c2',
  parentId: null,
  slug: 'odezhda',
  name: 'Одежда',
  path: '/odezhda/',
  depth: 0,
  position: 1,
  children: [],
};

const product: SellerProduct = {
  id: 'p1',
  shopId: 's1',
  categoryId: 'c1',
  slug: 'pled',
  title: 'Плед',
  description: 'Тёплый плед из шерсти',
  materials: ['шерсть'],
  tags: ['уют'],
  imageUrls: [],
  imageMediaIds: [],
  status: 'PUBLISHED',
  isHidden: false,
  moderationHiddenAt: null,
  moderationNote: null,
  publishedAt: '2026-01-01T00:00:00.000Z',
  priceFromMinor: 450_000,
  leadTimeDays: null,
  salesCount: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  variants: [
    {
      id: 'v1',
      productId: 'p1',
      title: 'Серый',
      attributes: { цвет: 'серый' },
      priceMinor: 450_000,
      stockQty: 3,
      reservedQty: 0,
      version: 1,
      isDefault: true,
      isActive: true,
      leadTimeDays: null,
    },
  ],
};

function renderForm(item: SellerProduct = product, onClose = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ProductEditForm product={item} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose };
}

beforeEach(() => {
  vi.clearAllMocks();
  listCategoriesMock.mockResolvedValue([category, secondCategory]);
  deleteMediaMock.mockResolvedValue(undefined);
  updateProductMock.mockResolvedValue(product);
});

describe('ProductEditForm', () => {
  it('отправляет PATCH с категорией, полями и активными вариантами', async () => {
    const { onClose } = renderForm();
    await screen.findByRole('option', { name: 'Пледы' });

    fireEvent.change(screen.getByLabelText(/^Название$/), {
      target: { value: 'Плед XL' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(updateProductMock).toHaveBeenCalledTimes(1));
    expect(updateProductMock).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({
        categoryId: 'c1',
        title: 'Плед XL',
        description: 'Тёплый плед из шерсти',
        materials: ['шерсть'],
        tags: ['уют'],
        imageUrls: [],
        imageMediaIds: [],
        variants: [
          expect.objectContaining({
            id: 'v1',
            title: 'Серый',
            priceMinor: 450_000,
            stockQty: 3,
          }),
        ],
      }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('не отправляет форму с коротким названием', async () => {
    renderForm();
    await screen.findByRole('option', { name: 'Пледы' });

    fireEvent.change(screen.getByLabelText(/^Название$/), { target: { value: 'X' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Название от 3 символов')).toBeInTheDocument();
    expect(updateProductMock).not.toHaveBeenCalled();
  });

  it('меняет категорию и сохраняет привязки к медиа без внешних ссылок', async () => {
    renderForm({
      ...product,
      imageUrls: ['https://media.test/m1.webp', 'https://example.com/old.png'],
      imageMediaIds: ['m1'],
    });
    await screen.findByRole('option', { name: 'Одежда' });

    fireEvent.change(screen.getByLabelText('Категория'), { target: { value: 'c2' } });
    fireEvent.change(screen.getByLabelText('Ссылки на фото'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(updateProductMock).toHaveBeenCalledTimes(1));
    expect(updateProductMock).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({
        categoryId: 'c2',
        imageMediaIds: ['m1'],
        imageUrls: [],
      }),
    );
  });

  it('удаляет привязанное к товару фото после сохранения', async () => {
    deleteMediaMock.mockRejectedValueOnce(new ApiError(409, 'MEDIA_IN_USE', 'Файл используется'));
    renderForm({
      ...product,
      imageUrls: ['https://media.test/m1.webp'],
      imageMediaIds: ['m1'],
    });
    await screen.findByRole('option', { name: 'Пледы' });

    fireEvent.click(screen.getByRole('button', { name: 'Удалить фото' }));
    expect(await screen.findByRole('status')).toHaveTextContent('после сохранения товара');
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(updateProductMock).toHaveBeenCalledWith(
        'p1',
        expect.objectContaining({ imageMediaIds: [] }),
      ),
    );
    await waitFor(() => expect(deleteMediaMock).toHaveBeenCalledTimes(2));
    expect(deleteMediaMock).toHaveBeenLastCalledWith('m1');
  });
});
import { describe, expect, it, vi } from 'vitest';
import { apiRequest } from './client';
import {
  createCategory,
  deleteCategory,
  listAdminCategories,
  listProducts,
  updateCategory,
} from './catalog';

vi.mock('./client', () => ({ apiRequest: vi.fn() }));

const apiRequestMock = vi.mocked(apiRequest);

describe('listProducts', () => {
  it('передаёт теги и сортировку в query string', async () => {
    apiRequestMock.mockResolvedValue({ items: [], nextCursor: null });

    await listProducts({
      category: 'odezhda',
      tags: ['лимит', 'кастом'],
      sort: 'price_asc',
      inStock: true,
    });

    const expected = new URLSearchParams({
      category: 'odezhda',
      tags: 'лимит,кастом',
      sort: 'price_asc',
      inStock: 'true',
    }).toString();
    expect(apiRequestMock).toHaveBeenCalledWith(`/products?${expected}`);
  });

  it('не тащит в URL сортировку по умолчанию и пустые теги', async () => {
    apiRequestMock.mockResolvedValue({ items: [], nextCursor: null });

    await listProducts({ tags: [], sort: 'new', inStock: false });

    expect(apiRequestMock).toHaveBeenCalledWith('/products');
  });
});

describe('админские категории', () => {
  it('listAdminCategories запрашивает /admin/categories', async () => {
    apiRequestMock.mockResolvedValue([]);

    await listAdminCategories();

    expect(apiRequestMock).toHaveBeenCalledWith('/admin/categories');
  });

  it('createCategory отправляет POST с именем, адресом и родителем', async () => {
    apiRequestMock.mockResolvedValue({});

    await createCategory({ name: 'Пледы', slug: 'pledy', parentId: 'k1' });

    expect(apiRequestMock).toHaveBeenCalledWith('/admin/categories', {
      method: 'POST',
      body: JSON.stringify({ name: 'Пледы', slug: 'pledy', parentId: 'k1' }),
    });
  });

  it('updateCategory отправляет PATCH и перенос в корень как parentId: null', async () => {
    apiRequestMock.mockResolvedValue({});

    await updateCategory('c1', { parentId: null, position: 2 });

    expect(apiRequestMock).toHaveBeenCalledWith('/admin/categories/c1', {
      method: 'PATCH',
      body: JSON.stringify({ parentId: null, position: 2 }),
    });
  });

  it('deleteCategory отправляет DELETE', async () => {
    apiRequestMock.mockResolvedValue(undefined);

    await deleteCategory('c1');

    expect(apiRequestMock).toHaveBeenCalledWith('/admin/categories/c1', { method: 'DELETE' });
  });
});

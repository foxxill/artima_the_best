import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiRequest } from './client';
import {
  createAttribute,
  createAttributeOption,
  deleteAttribute,
  deleteAttributeOption,
  getTaxonomy,
  listAdminAttributes,
  updateAttribute,
  updateAttributeOption,
} from './taxonomy';

vi.mock('./client', () => ({ apiRequest: vi.fn() }));

const apiRequestMock = vi.mocked(apiRequest);

beforeEach(() => {
  vi.clearAllMocks();
  apiRequestMock.mockResolvedValue({});
});

describe('публичный словарь', () => {
  it('getTaxonomy читает /taxonomy', async () => {
    await getTaxonomy();

    expect(apiRequestMock).toHaveBeenCalledWith('/taxonomy');
  });
});

describe('словарь в админке', () => {
  it('listAdminAttributes без категории не добавляет query', async () => {
    await listAdminAttributes();

    expect(apiRequestMock).toHaveBeenCalledWith('/admin/attributes');
  });

  it('listAdminAttributes фильтрует по категории', async () => {
    await listAdminAttributes('cat-1');

    expect(apiRequestMock).toHaveBeenCalledWith(
      '/admin/attributes?categoryId=cat-1',
    );
  });

  it('createAttribute отправляет POST с определением и опциями', async () => {
    await createAttribute({
      categoryId: 'cat-1',
      code: 'material',
      name: 'Материал',
      type: 'SELECT',
      options: [{ value: 'Хлопок', slug: 'hlopok' }],
    });

    expect(apiRequestMock).toHaveBeenCalledWith('/admin/attributes', {
      method: 'POST',
      body: JSON.stringify({
        categoryId: 'cat-1',
        code: 'material',
        name: 'Материал',
        type: 'SELECT',
        options: [{ value: 'Хлопок', slug: 'hlopok' }],
      }),
    });
  });

  it('updateAttribute и deleteAttribute кодируют id', async () => {
    await updateAttribute('def 1', { isRequired: true });
    await deleteAttribute('def 1');

    expect(apiRequestMock).toHaveBeenNthCalledWith(1, '/admin/attributes/def%201', {
      method: 'PATCH',
      body: JSON.stringify({ isRequired: true }),
    });
    expect(apiRequestMock).toHaveBeenNthCalledWith(2, '/admin/attributes/def%201', {
      method: 'DELETE',
    });
  });

  it('CRUD опций использует вложенные маршруты определения', async () => {
    await createAttributeOption('def-1', { value: 'Лён' });
    await updateAttributeOption('def-1', 'opt 2', { value: 'Лён-2' });
    await deleteAttributeOption('def-1', 'opt 2');

    expect(apiRequestMock).toHaveBeenNthCalledWith(1, '/admin/attributes/def-1/options', {
      method: 'POST',
      body: JSON.stringify({ value: 'Лён' }),
    });
    expect(apiRequestMock).toHaveBeenNthCalledWith(
      2,
      '/admin/attributes/def-1/options/opt%202',
      { method: 'PATCH', body: JSON.stringify({ value: 'Лён-2' }) },
    );
    expect(apiRequestMock).toHaveBeenNthCalledWith(
      3,
      '/admin/attributes/def-1/options/opt%202',
      { method: 'DELETE' },
    );
  });
});

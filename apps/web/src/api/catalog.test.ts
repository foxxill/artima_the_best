import { describe, expect, it, vi } from 'vitest';
import { apiRequest } from './client';
import { listProducts } from './catalog';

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

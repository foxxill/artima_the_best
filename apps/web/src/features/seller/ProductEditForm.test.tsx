import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateProduct } from '../../api/seller';
import type { SellerProduct } from '../../api/types';
import { ProductEditForm } from './ProductEditForm';

vi.mock('../../api/seller', () => ({
  updateProduct: vi.fn(),
}));

const updateProductMock = vi.mocked(updateProduct);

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

function renderForm(onClose = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ProductEditForm product={product} onClose={onClose} />
    </QueryClientProvider>,
  );
  return { onClose };
}

beforeEach(() => {
  vi.clearAllMocks();
  updateProductMock.mockResolvedValue(product);
});

describe('ProductEditForm', () => {
  it('отправляет PATCH с полями и активными вариантами', async () => {
    const { onClose } = renderForm();

    fireEvent.change(screen.getByLabelText(/^Название$/), {
      target: { value: 'Плед XL' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(updateProductMock).toHaveBeenCalledTimes(1));
    expect(updateProductMock).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({
        title: 'Плед XL',
        description: 'Тёплый плед из шерсти',
        materials: ['шерсть'],
        tags: ['уют'],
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

    fireEvent.change(screen.getByLabelText(/^Название$/), { target: { value: 'X' } });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Название от 3 символов')).toBeInTheDocument();
    expect(updateProductMock).not.toHaveBeenCalled();
  });
});
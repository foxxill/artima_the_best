import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  listSellerProducts,
  restoreProduct,
  setProductVisibility,
  unpublishProduct,
} from '../../api/seller';
import type { SellerProduct } from '../../api/types';
import { SellerProducts } from './SellerProducts';

vi.mock('../../api/seller', () => ({
  listSellerProducts: vi.fn(),
  publishProduct: vi.fn(),
  unpublishProduct: vi.fn(),
  archiveProduct: vi.fn(),
  restoreProduct: vi.fn(),
  setProductVisibility: vi.fn(),
  updateProduct: vi.fn(),
  createProduct: vi.fn(),
  adjustStock: vi.fn(),
}));

const listMock = vi.mocked(listSellerProducts);
const unpublishMock = vi.mocked(unpublishProduct);
const restoreMock = vi.mocked(restoreProduct);
const visibilityMock = vi.mocked(setProductVisibility);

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

function renderProducts() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <SellerProducts shopSlug="my-shop" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listMock.mockResolvedValue([product]);
  unpublishMock.mockResolvedValue({ ...product, status: 'DRAFT' });
  restoreMock.mockResolvedValue({ ...product, status: 'DRAFT' });
  visibilityMock.mockResolvedValue({ ...product, isHidden: true });
});

describe('SellerProducts', () => {
  it('показывает статус и снимает товар с публикации', async () => {
    renderProducts();

    expect(await screen.findByText('Плед')).toBeInTheDocument();
    expect(screen.getByText('опубликован')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Снять с публикации' }));

    await waitFor(() => expect(unpublishMock).toHaveBeenCalledWith('p1'));
  });

  it('для скрытого товара предлагает показать его, а не отправляет на витрину', async () => {
    listMock.mockResolvedValue([{ ...product, isHidden: true }]);
    renderProducts();

    expect(await screen.findByText('Плед')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'На витрине' })).not.toBeInTheDocument();

    const card = screen.getByText('Плед').closest('li');
    expect(card).not.toBeNull();
    fireEvent.click(within(card as HTMLElement).getByRole('button', { name: 'Показать' }));

    await waitFor(() => expect(visibilityMock).toHaveBeenCalledWith('p1', false));
  });

  it('архивный товар можно восстановить', async () => {
    listMock.mockResolvedValue([{ ...product, status: 'ARCHIVED' }]);
    renderProducts();

    expect(await screen.findByText('Плед')).toBeInTheDocument();
    expect(screen.getByText('в архиве')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Восстановить' }));

    await waitFor(() => expect(restoreMock).toHaveBeenCalledWith('p1'));
  });

  it('товар, скрытый модератором, помечен, показывает сообщение и не ведёт на витрину', async () => {
    listMock.mockResolvedValue([
      {
        ...product,
        moderationHiddenAt: '2026-01-02T00:00:00.000Z',
        moderationNote: 'Фото не соответствуют товару',
      },
    ]);
    renderProducts();

    expect(await screen.findByText('Плед')).toBeInTheDocument();
    expect(screen.getByText('скрыт модератором')).toBeInTheDocument();
    expect(screen.getByText('Модератор: Фото не соответствуют товару')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'На витрине' })).not.toBeInTheDocument();
  });
});

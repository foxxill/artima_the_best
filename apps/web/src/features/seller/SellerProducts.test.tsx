import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import {
  bulkUpdateProducts,
  deleteProduct,
  duplicateProduct,
  listSellerProducts,
  publishProduct,
  restoreProduct,
  setProductVisibility,
  unpublishProduct,
} from '../../api/seller';
import { getTaxonomy } from '../../api/taxonomy';
import type { PublicTaxonomyDefinition, SellerProduct } from '../../api/types';
import { SellerProducts } from './SellerProducts';

vi.mock('../catalog/queries', () => ({
  useCategories: () => ({ data: [] }),
}));

vi.mock('../../api/taxonomy', () => ({
  getTaxonomy: vi.fn(),
}));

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
  bulkUpdateProducts: vi.fn(),
  duplicateProduct: vi.fn(),
  deleteProduct: vi.fn(),
}));

const listMock = vi.mocked(listSellerProducts);
const unpublishMock = vi.mocked(unpublishProduct);
const restoreMock = vi.mocked(restoreProduct);
const visibilityMock = vi.mocked(setProductVisibility);
const bulkMock = vi.mocked(bulkUpdateProducts);
const duplicateMock = vi.mocked(duplicateProduct);
const deleteMock = vi.mocked(deleteProduct);
const publishMock = vi.mocked(publishProduct);
const getTaxonomyMock = vi.mocked(getTaxonomy);

const materialDefinition: PublicTaxonomyDefinition = {
  id: 'd-material',
  categoryId: 'c1',
  code: 'material',
  name: 'Материал',
  help: null,
  type: 'MULTISELECT',
  unit: null,
  isRequired: true,
  isFilterable: true,
  includeDescendants: true,
  position: 0,
  options: [],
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
  attributes: {},
  imageUrls: [],
  imageMediaIds: [],
  status: 'PUBLISHED',
  isHidden: false,
  moderationHiddenAt: null,
  moderationNote: null,
  publishedAt: '2026-01-01T00:00:00.000Z',
  priceFromMinor: 450_000,
  leadTimeDays: null,
  availabilityMode: 'IN_STOCK',
  productionDaysMin: null,
  productionDaysMax: null,
  preorderShipDate: null,
  editionSize: null,
  editionNumber: null,
  scheduledPublishAt: null,
  salesCount: 0,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  variants: [
    {
      id: 'v1',
      productId: 'p1',
      shopId: 's1',
      title: 'Серый',
      attributes: { цвет: 'серый' },
      axisValues: {},
      sku: null,
      imageMediaId: null,
      imageUrl: null,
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
  getTaxonomyMock.mockResolvedValue({ categories: [], definitions: [materialDefinition] });
  unpublishMock.mockResolvedValue({ ...product, status: 'DRAFT' });
  restoreMock.mockResolvedValue({ ...product, status: 'DRAFT' });
  visibilityMock.mockResolvedValue({ ...product, isHidden: true });
  bulkMock.mockResolvedValue({ updated: ['p1'], failed: [] });
  duplicateMock.mockResolvedValue({ ...product, id: 'p2', title: 'Плед (копия)', status: 'DRAFT' });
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

  it('выбор товара показывает панель, «Скрыть с витрины» уходит в пачку', async () => {
    renderProducts();

    fireEvent.click(await screen.findByLabelText('Выбрать Плед'));
    expect(screen.getByText('Выбрано товаров: 1')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Скрыть с витрины' }));

    await waitFor(() =>
      expect(bulkMock).toHaveBeenCalledWith({ productIds: ['p1'], patch: { isHidden: true } }),
    );
  });

  it('частичные ошибки пачки показываются списком', async () => {
    bulkMock.mockResolvedValue({
      updated: [],
      failed: [{ productId: 'p1', code: 'SHOP_NOT_ACTIVE' }],
    });
    renderProducts();

    fireEvent.click(await screen.findByLabelText('Выбрать Плед'));
    fireEvent.click(screen.getByRole('button', { name: 'Опубликовать' }));

    expect(await screen.findByText('Не удалось обновить:')).toBeInTheDocument();
    expect(screen.getByText('p1: SHOP_NOT_ACTIVE')).toBeInTheDocument();
    // Отказной товар остаётся выбранным для повторной попытки.
    expect(screen.getByLabelText('Выбрать Плед')).toBeChecked();
  });

  it('«Копировать» создаёт черновик через отдельный маршрут', async () => {
    renderProducts();

    fireEvent.click(await screen.findByRole('button', { name: 'Копировать' }));

    await waitFor(() => expect(duplicateMock).toHaveBeenCalledWith('p1'));
  });

  it('422 ATTRIBUTE_REQUIRED называет незаполненные характеристики', async () => {
    listMock.mockResolvedValue([{ ...product, status: 'DRAFT' }]);
    publishMock.mockRejectedValue(
      new ApiError(422, 'ATTRIBUTE_REQUIRED', 'Заполните обязательные характеристики', {
        missing: ['material'],
      }),
    );
    renderProducts();

    fireEvent.click(await screen.findByRole('button', { name: 'Опубликовать' }));

    expect(
      await screen.findByText(/Для публикации заполните характеристики: Материал/),
    ).toBeInTheDocument();
  });

  it('«Удалить» есть только у черновика и требует подтверждения (этап 2.5)', async () => {
    listMock.mockResolvedValue([{ ...product, status: 'DRAFT' }]);
    deleteMock.mockResolvedValue(undefined);
    renderProducts();

    fireEvent.click(await screen.findByRole('button', { name: 'Удалить' }));
    expect(deleteMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Удалить навсегда' }));

    await waitFor(() => expect(deleteMock).toHaveBeenCalledWith('p1'));
  });

  it('у опубликованного товара кнопки «Удалить» нет', async () => {
    renderProducts();

    await screen.findByRole('button', { name: 'Снять с публикации' });
    expect(screen.queryByRole('button', { name: 'Удалить' })).not.toBeInTheDocument();
  });

  it('409 PRODUCT_HAS_ORDERS объясняет, что товар нужно перенести в архив', async () => {
    listMock.mockResolvedValue([{ ...product, status: 'DRAFT' }]);
    deleteMock.mockRejectedValue(
      new ApiError(409, 'PRODUCT_HAS_ORDERS', 'Товар есть в заказах — перенесите его в архив'),
    );
    renderProducts();

    fireEvent.click(await screen.findByRole('button', { name: 'Удалить' }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить навсегда' }));

    expect(
      await screen.findByText(/Товар есть в заказах — перенесите его в архив/),
    ).toBeInTheDocument();
  });
});



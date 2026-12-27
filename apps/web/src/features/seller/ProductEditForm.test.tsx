import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listCategories } from '../../api/catalog';
import { ApiError } from '../../api/client';
import { deleteMedia } from '../../api/media';
import { cancelProductSchedule, scheduleProductPublish, updateProduct } from '../../api/seller';
import { getTaxonomy } from '../../api/taxonomy';
import type { Category, PublicTaxonomyDefinition, SellerProduct } from '../../api/types';
import { ProductEditForm } from './ProductEditForm';

vi.mock('../../api/catalog', () => ({
  listCategories: vi.fn(),
}));

vi.mock('../../api/taxonomy', () => ({
  getTaxonomy: vi.fn(),
}));

vi.mock('../../api/media', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/media')>();
  return { ...actual, deleteMedia: vi.fn() };
});

vi.mock('../../api/seller', () => ({
  updateProduct: vi.fn(),
  scheduleProductPublish: vi.fn(),
  cancelProductSchedule: vi.fn(),
}));

const listCategoriesMock = vi.mocked(listCategories);
const getTaxonomyMock = vi.mocked(getTaxonomy);
const deleteMediaMock = vi.mocked(deleteMedia);
const updateProductMock = vi.mocked(updateProduct);
const scheduleMock = vi.mocked(scheduleProductPublish);
const cancelScheduleMock = vi.mocked(cancelProductSchedule);

const category: Category = {
  id: 'c1',
  parentId: null,
  slug: 'pledy',
  name: 'Пледы',
  path: '/dom/tekstil/pledy/',
  depth: 0,
  position: 0,
  isActive: true,
  seoTitle: null,
  seoDescription: null,
  heroText: null,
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
  isActive: true,
  seoTitle: null,
  seoDescription: null,
  heroText: null,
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
  attributes: { material: ['hlopok'] },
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

const materialDefinition: PublicTaxonomyDefinition = {
  id: 'd-material',
  categoryId: 'c1',
  code: 'material',
  name: 'Материал',
  help: null,
  type: 'MULTISELECT',
  unit: null,
  isRequired: false,
  isFilterable: true,
  includeDescendants: true,
  position: 0,
  options: [{ slug: 'hlopok', value: 'Хлопок', position: 0, productCount: 1 }],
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
  getTaxonomyMock.mockResolvedValue({
    categories: [category, secondCategory],
    definitions: [materialDefinition],
  });
  deleteMediaMock.mockResolvedValue(undefined);
  updateProductMock.mockResolvedValue(product);
  scheduleMock.mockResolvedValue(product);
  cancelScheduleMock.mockResolvedValue(undefined);
});

describe('ProductEditForm', () => {
  it('отправляет PATCH с категорией, полями и активными вариантами', async () => {
    const { onClose } = renderForm();
    await screen.findByRole('option', { name: 'Пледы' });
    await screen.findByLabelText('Хлопок');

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
        attributes: { material: ['hlopok'] },
        availabilityMode: 'IN_STOCK',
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
        // Новая категория не знает `material`: несовместимое значение сброшено.
        attributes: {},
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

  it('планирует публикацию черновика и передаёт ISO-дату', async () => {
    renderForm({ ...product, status: 'DRAFT', publishedAt: null });

    const input = screen.getByLabelText('Дата публикации');
    fireEvent.change(input, { target: { value: '2026-12-31T10:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Запланировать' }));

    await waitFor(() => expect(scheduleMock).toHaveBeenCalledTimes(1));
    const [productId, iso] = scheduleMock.mock.calls[0] ?? [];
    expect(productId).toBe('p1');
    expect(new Date(iso ?? '').toISOString()).toBe(new Date('2026-12-31T10:30').toISOString());
  });

  it('показывает запланированную дату и снимает расписание', async () => {
    renderForm({
      ...product,
      status: 'DRAFT',
      publishedAt: null,
      scheduledPublishAt: '2027-01-05T09:00:00.000Z',
    });

    expect(screen.getByText(/Запланировано:/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Снять расписание' }));

    await waitFor(() => expect(cancelScheduleMock).toHaveBeenCalledWith('p1'));
  });

  it('у опубликованного товара блока отложенной публикации нет', () => {
    renderForm();

    expect(screen.queryByText('Отложенная публикация')).not.toBeInTheDocument();
  });

  it('не отправляет предзаказ без даты отправки', async () => {
    renderForm();
    await screen.findByRole('option', { name: 'Пледы' });

    fireEvent.change(screen.getByLabelText('Способ наличия'), {
      target: { value: 'PREORDER' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Предзаказ: укажите дату отправки')).toBeInTheDocument();
    expect(updateProductMock).not.toHaveBeenCalled();
  });

  it('показывает оси и SKU варианта и отправляет их в PATCH', async () => {
    renderForm({
      ...product,
      variants: [
        {
          id: 'v1',
          productId: 'p1',
          shopId: 's1',
          title: 'Серый',
          attributes: { цвет: 'серый' },
          axisValues: { Цвет: 'Серый' },
          sku: 'SKU-1',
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
    });
    await screen.findByRole('option', { name: 'Пледы' });

    expect(screen.getByLabelText('Название оси 1')).toHaveValue('Цвет');
    expect(screen.getByLabelText('Значения оси 1')).toHaveValue('Серый');
    expect(screen.getByLabelText('SKU варианта 1')).toHaveValue('SKU-1');

    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(updateProductMock).toHaveBeenCalledTimes(1));
    expect(updateProductMock).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({
        variants: [
          expect.objectContaining({
            id: 'v1',
            axisValues: { Цвет: 'Серый' },
            sku: 'SKU-1',
            imageMediaId: null,
          }),
        ],
      }),
    );
  });
});

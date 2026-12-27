import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listCategories } from '../../api/catalog';
import { createProduct } from '../../api/seller';
import { getTaxonomy } from '../../api/taxonomy';
import type { Category, PublicTaxonomyDefinition, SellerProduct } from '../../api/types';
import { ProductForm } from './ProductForm';

vi.mock('../../api/catalog', () => ({
  listCategories: vi.fn(),
}));

vi.mock('../../api/seller', () => ({
  createProduct: vi.fn(),
}));

vi.mock('../../api/taxonomy', () => ({
  getTaxonomy: vi.fn(),
}));

const listCategoriesMock = vi.mocked(listCategories);
const createProductMock = vi.mocked(createProduct);
const getTaxonomyMock = vi.mocked(getTaxonomy);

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

const createdProduct: SellerProduct = {
  id: 'p1',
  shopId: 's1',
  categoryId: 'c1',
  slug: 'pled-krupnoy-vyazki',
  title: 'Плед крупной вязки',
  description: 'Тёплый плед крупной вязки из шерсти мериноса',
  materials: ['шерсть'],
  tags: [],
  attributes: {},
  imageUrls: [],
  imageMediaIds: [],
  status: 'DRAFT',
  isHidden: false,
  moderationHiddenAt: null,
  moderationNote: null,
  publishedAt: null,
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
  variants: [],
};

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
  options: [{ slug: 'hlopok', value: 'Хлопок', position: 0, productCount: 1 }],
};

function renderForm() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ProductForm />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listCategoriesMock.mockResolvedValue([category]);
  createProductMock.mockResolvedValue(createdProduct);
  getTaxonomyMock.mockResolvedValue({
    categories: [category],
    definitions: [materialDefinition],
  });
});

describe('ProductForm', () => {
  it('не спрашивает slug: адрес товара строит сервер', async () => {
    renderForm();

    await screen.findByRole('option', { name: 'Пледы' });

    expect(screen.queryByPlaceholderText('pled-krupnoy-vyazki')).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/slug/i)).not.toBeInTheDocument();
  });

  it('отправляет POST без slug', async () => {
    renderForm();

    await screen.findByRole('option', { name: 'Пледы' });

    fireEvent.change(screen.getByLabelText(/Категория/), { target: { value: 'c1' } });
    fireEvent.change(screen.getByPlaceholderText('Плед крупной вязки'), {
      target: { value: 'Плед крупной вязки' },
    });
    fireEvent.change(screen.getByPlaceholderText('Материал, размеры, особенности ухода'), {
      target: { value: 'Тёплый плед крупной вязки из шерсти мериноса' },
    });
    fireEvent.change(screen.getByPlaceholderText('Основной вариант'), {
      target: { value: 'Основной вариант' },
    });
    fireEvent.change(screen.getByLabelText(/Цена, ₽/), { target: { value: '4500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Создать черновик' }));

    await waitFor(() => expect(createProductMock).toHaveBeenCalledTimes(1));

    const payload = createProductMock.mock.calls[0]?.[0];
    expect(payload).toMatchObject({
      categoryId: 'c1',
      title: 'Плед крупной вязки',
      materials: [],
      tags: [],
    });
    expect(payload).not.toHaveProperty('slug');
    expect(payload?.variants[0]).toMatchObject({
      title: 'Основной вариант',
      priceMinor: 450_000,
    });
  });

  it('показывает словарь категории, подсказку и отправляет характеристики', async () => {
    renderForm();
    await screen.findByRole('option', { name: 'Пледы' });

    fireEvent.change(screen.getByLabelText(/Категория/), { target: { value: 'c1' } });
    expect(await screen.findByText(/Для публикации заполните: Материал/)).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('Плед крупной вязки'), {
      target: { value: 'Плед крупной вязки' },
    });
    fireEvent.change(screen.getByPlaceholderText('Материал, размеры, особенности ухода'), {
      target: { value: 'Тёплый плед крупной вязки из шерсти мериноса' },
    });
    fireEvent.change(screen.getByPlaceholderText('Основной вариант'), {
      target: { value: 'Основной вариант' },
    });
    fireEvent.change(screen.getByLabelText(/Цена, ₽/), { target: { value: '4500' } });
    fireEvent.click(screen.getByLabelText('Хлопок'));
    fireEvent.click(screen.getByRole('button', { name: 'Создать черновик' }));

    await waitFor(() => expect(createProductMock).toHaveBeenCalledTimes(1));
    expect(createProductMock.mock.calls[0]?.[0]).toMatchObject({
      attributes: { material: ['hlopok'] },
    });
  });

  it('отправляет режим наличия и срок изготовления', async () => {
    renderForm();
    await screen.findByRole('option', { name: 'Пледы' });

    fireEvent.change(screen.getByLabelText(/Категория/), { target: { value: 'c1' } });
    fireEvent.change(screen.getByLabelText('Способ наличия'), {
      target: { value: 'MADE_TO_ORDER' },
    });
    fireEvent.change(screen.getByLabelText('Срок изготовления, от'), {
      target: { value: '5' },
    });
    fireEvent.change(screen.getByLabelText('Срок изготовления, до'), {
      target: { value: '7' },
    });
    fireEvent.change(screen.getByPlaceholderText('Плед крупной вязки'), {
      target: { value: 'Плед крупной вязки' },
    });
    fireEvent.change(screen.getByPlaceholderText('Материал, размеры, особенности ухода'), {
      target: { value: 'Тёплый плед крупной вязки из шерсти мериноса' },
    });
    fireEvent.change(screen.getByPlaceholderText('Основной вариант'), {
      target: { value: 'Основной вариант' },
    });
    fireEvent.change(screen.getByLabelText(/Цена, ₽/), { target: { value: '4500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Создать черновик' }));

    await waitFor(() => expect(createProductMock).toHaveBeenCalledTimes(1));
    expect(createProductMock.mock.calls[0]?.[0]).toMatchObject({
      availabilityMode: 'MADE_TO_ORDER',
      productionDaysMin: 5,
      productionDaysMax: 7,
    });
  });

  it('не отправляет изготовление на заказ без срока', async () => {
    renderForm();
    await screen.findByRole('option', { name: 'Пледы' });

    fireEvent.change(screen.getByLabelText(/Категория/), { target: { value: 'c1' } });
    fireEvent.change(screen.getByLabelText('Способ наличия'), {
      target: { value: 'MADE_TO_ORDER' },
    });
    fireEvent.change(screen.getByPlaceholderText('Плед крупной вязки'), {
      target: { value: 'Плед крупной вязки' },
    });
    fireEvent.change(screen.getByPlaceholderText('Материал, размеры, особенности ухода'), {
      target: { value: 'Тёплый плед крупной вязки из шерсти мериноса' },
    });
    fireEvent.change(screen.getByPlaceholderText('Основной вариант'), {
      target: { value: 'Основной вариант' },
    });
    fireEvent.change(screen.getByLabelText(/Цена, ₽/), { target: { value: '4500' } });
    fireEvent.click(screen.getByRole('button', { name: 'Создать черновик' }));

    expect(
      await screen.findByText('Изготовление на заказ: укажите минимум и максимум дней'),
    ).toBeInTheDocument();
    expect(createProductMock).not.toHaveBeenCalled();
  });

  it('матрица осей создаёт варианты с осями и SKU', async () => {
    renderForm();
    await screen.findByRole('option', { name: 'Пледы' });

    fireEvent.change(screen.getByLabelText(/Категория/), { target: { value: 'c1' } });
    fireEvent.change(screen.getByPlaceholderText('Плед крупной вязки'), {
      target: { value: 'Плед крупной вязки' },
    });
    fireEvent.change(screen.getByPlaceholderText('Материал, размеры, особенности ухода'), {
      target: { value: 'Тёплый плед крупной вязки из шерсти мериноса' },
    });

    fireEvent.click(screen.getByRole('button', { name: '+ Ось' }));
    fireEvent.change(screen.getByLabelText('Название оси 1'), { target: { value: 'Цвет' } });
    fireEvent.change(screen.getByLabelText('Значения оси 1'), {
      target: { value: 'Белый, Чёрный' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Собрать комбинации' }));

    expect(screen.getByPlaceholderText('Основной вариант')).toHaveValue('Белый');
    expect(screen.getByPlaceholderText('Например: бежевый')).toHaveValue('Чёрный');

    const prices = screen.getAllByLabelText(/Цена, ₽/);
    fireEvent.change(prices[0] as HTMLElement, { target: { value: '4500' } });
    fireEvent.change(prices[1] as HTMLElement, { target: { value: '4700' } });
    fireEvent.change(screen.getByLabelText('SKU варианта 1'), { target: { value: 'SKU-1' } });

    fireEvent.click(screen.getByRole('button', { name: 'Создать черновик' }));

    await waitFor(() => expect(createProductMock).toHaveBeenCalledTimes(1));
    const payload = createProductMock.mock.calls[0]?.[0];
    expect(payload?.variants[0]).toMatchObject({
      title: 'Белый',
      axisValues: { Цвет: 'Белый' },
      sku: 'SKU-1',
      imageMediaId: null,
    });
    expect(payload?.variants[1]).toMatchObject({
      title: 'Чёрный',
      axisValues: { Цвет: 'Чёрный' },
      sku: null,
    });
  });
});

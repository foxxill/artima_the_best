import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { listAdminCategories } from '../../api/catalog';
import {
  createAttribute,
  createAttributeOption,
  deleteAttribute,
  deleteAttributeOption,
  listAdminAttributes,
  updateAttribute,
  updateAttributeOption,
} from '../../api/taxonomy';
import type { AdminAttribute, AdminCategory } from '../../api/types';
import { TaxonomyPage } from './TaxonomyPage';

vi.mock('../../api/catalog', () => ({ listAdminCategories: vi.fn() }));
vi.mock('../../api/taxonomy', () => ({
  listAdminAttributes: vi.fn(),
  createAttribute: vi.fn(),
  updateAttribute: vi.fn(),
  deleteAttribute: vi.fn(),
  createAttributeOption: vi.fn(),
  updateAttributeOption: vi.fn(),
  deleteAttributeOption: vi.fn(),
}));

const listCategoriesMock = vi.mocked(listAdminCategories);
const listAttributesMock = vi.mocked(listAdminAttributes);
const createAttributeMock = vi.mocked(createAttribute);
const updateAttributeMock = vi.mocked(updateAttribute);
const deleteAttributeMock = vi.mocked(deleteAttribute);
const createOptionMock = vi.mocked(createAttributeOption);
const updateOptionMock = vi.mocked(updateAttributeOption);
const deleteOptionMock = vi.mocked(deleteAttributeOption);

const pledy: AdminCategory = {
  id: 'c1',
  parentId: 'k1',
  slug: 'pledy',
  name: 'Пледы',
  path: '/dom/pledy/',
  depth: 1,
  position: 0,
  isActive: true,
  seoTitle: null,
  seoDescription: null,
  heroText: null,
  productCount: 4,
  children: [],
};

const dom: AdminCategory = {
  id: 'k1',
  parentId: null,
  slug: 'dom',
  name: 'Дом',
  path: '/dom/',
  depth: 0,
  position: 0,
  isActive: true,
  seoTitle: null,
  seoDescription: null,
  heroText: null,
  productCount: 0,
  children: [pledy],
};

const material: AdminAttribute = {
  id: 'd-material',
  categoryId: 'c1',
  code: 'material',
  name: 'Материал',
  help: 'Основной материал изделия',
  type: 'MULTISELECT',
  unit: null,
  isRequired: true,
  isFilterable: true,
  includeDescendants: true,
  position: 0,
  isActive: true,
  usageCount: 3,
  options: [
    {
      id: 'o1',
      slug: 'hlopok',
      value: 'Хлопок',
      synonyms: ['коттон'],
      position: 0,
      isActive: true,
      usageCount: 2,
    },
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <TaxonomyPage />
    </QueryClientProvider>,
  );
}

async function openCategory(): Promise<void> {
  renderPage();
  await screen.findByRole('heading', { name: 'Характеристики' });
  fireEvent.click(screen.getByRole('button', { name: /Пледы/ }));
  await screen.findByText('Материал');
}

beforeEach(() => {
  vi.clearAllMocks();
  listCategoriesMock.mockResolvedValue([dom]);
  listAttributesMock.mockResolvedValue([material]);
  createAttributeMock.mockResolvedValue(material);
  updateAttributeMock.mockResolvedValue(material);
  deleteAttributeMock.mockResolvedValue(undefined);
  createOptionMock.mockResolvedValue(material.options[0]!);
  updateOptionMock.mockResolvedValue(material.options[0]!);
  deleteOptionMock.mockResolvedValue(undefined);
});

describe('TaxonomyPage', () => {
  it('по выбору категории показывает определения, счётчики и значения справочника', async () => {
    await openCategory();

    expect(listAttributesMock).toHaveBeenCalledWith('c1');
    expect(screen.getByText('обязательная')).toBeInTheDocument();
    expect(screen.getByText('фильтр')).toBeInTheDocument();
    expect(screen.getByText(/товаров: 3/)).toBeInTheDocument();
    expect(screen.getByText('Хлопок')).toBeInTheDocument();
    expect(screen.getByText(/товаров: 2/)).toBeInTheDocument();
    expect(screen.getByText('Основной материал изделия')).toBeInTheDocument();
  });

  it('создаёт определение с опциями, разобранными из строк справочника', async () => {
    await openCategory();

    fireEvent.change(screen.getByLabelText('Код новой характеристики'), {
      target: { value: 'cvet' },
    });
    fireEvent.change(screen.getByLabelText('Название новой характеристики'), {
      target: { value: 'Цвет' },
    });
    fireEvent.change(screen.getByLabelText('Значения нового справочника'), {
      target: { value: 'Белый | belyj | белый, светлый' },
    });
    fireEvent.click(screen.getByLabelText('Обязательная характеристика'));
    fireEvent.click(screen.getByRole('button', { name: 'Создать характеристику' }));

    await waitFor(() =>
      expect(createAttributeMock).toHaveBeenCalledWith({
        categoryId: 'c1',
        code: 'cvet',
        name: 'Цвет',
        type: 'SELECT',
        isRequired: true,
        isFilterable: false,
        includeDescendants: true,
        options: [{ value: 'Белый', slug: 'belyj', synonyms: ['белый', 'светлый'] }],
      }),
    );
  });

  it('409 ATTRIBUTE_CODE_TAKEN объясняется по-человечески', async () => {
    createAttributeMock.mockRejectedValue(
      new ApiError(409, 'ATTRIBUTE_CODE_TAKEN', 'Характеристика с таким кодом уже есть'),
    );
    await openCategory();

    fireEvent.change(screen.getByLabelText('Код новой характеристики'), {
      target: { value: 'material' },
    });
    fireEvent.change(screen.getByLabelText('Название новой характеристики'), {
      target: { value: 'Материал' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Создать характеристику' }));

    expect(
      await screen.findByText('Такой код уже есть в этой категории — выберите другой'),
    ).toBeInTheDocument();
  });

  it('правит определение без кода и типа и может выключить его', async () => {
    await openCategory();

    fireEvent.click(screen.getByRole('button', { name: 'Изменить Материал' }));
    fireEvent.change(screen.getByLabelText('Название: Материал'), {
      target: { value: 'Материал изделия' },
    });
    fireEvent.click(screen.getByLabelText('Активна: Материал'));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить характеристику' }));

    await waitFor(() =>
      expect(updateAttributeMock).toHaveBeenCalledWith('d-material', {
        name: 'Материал изделия',
        help: 'Основной материал изделия',
        isRequired: true,
        isFilterable: true,
        includeDescendants: true,
        position: 0,
        isActive: false,
      }),
    );
  });

  it('используемое определение не удаляется: 409 показывается в диалоге', async () => {
    deleteAttributeMock.mockRejectedValue(
      new ApiError(409, 'ATTRIBUTE_IN_USE', 'Характеристика используется в товарах', {
        usageCount: 3,
      }),
    );
    await openCategory();

    fireEvent.click(screen.getByRole('button', { name: 'Удалить Материал' }));
    fireEvent.click(screen.getByRole('button', { name: 'Удалить характеристику' }));

    expect(
      await screen.findByText('Характеристика используется в товарах'),
    ).toBeInTheDocument();
    expect(deleteAttributeMock).toHaveBeenCalledWith('d-material');
  });

  it('добавляет и правит значения справочника', async () => {
    await openCategory();

    fireEvent.change(screen.getByLabelText('Новое значение: Материал'), {
      target: { value: 'Лён' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Добавить значение' }));

    await waitFor(() =>
      expect(createOptionMock).toHaveBeenCalledWith('d-material', { value: 'Лён' }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Изменить значение Хлопок' }));
    fireEvent.change(screen.getByLabelText('Синонимы: Хлопок'), {
      target: { value: 'коттон, бавовна' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить значение' }));

    await waitFor(() =>
      expect(updateOptionMock).toHaveBeenCalledWith('d-material', 'o1', {
        value: 'Хлопок',
        synonyms: ['коттон', 'бавовна'],
        isActive: true,
      }),
    );
  });
});

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createCategory,
  deleteCategory,
  listAdminCategories,
  updateCategory,
} from '../../api/catalog';
import type { AdminCategory } from '../../api/types';
import { CategoriesPage } from './CategoriesPage';

vi.mock('../../api/catalog', () => ({
  listAdminCategories: vi.fn(),
  createCategory: vi.fn(),
  updateCategory: vi.fn(),
  deleteCategory: vi.fn(),
}));

const listMock = vi.mocked(listAdminCategories);
const createMock = vi.mocked(createCategory);
const updateMock = vi.mocked(updateCategory);
const deleteMock = vi.mocked(deleteCategory);

const pledy: AdminCategory = {
  id: 'c1',
  parentId: 'k1',
  slug: 'pledy',
  name: 'Пледы',
  path: '/dom/pledy/',
  depth: 1,
  position: 0,
  isActive: true,
  seoTitle: 'Пледы ручной работы',
  seoDescription: 'Каталог пледов крупной вязки',
  heroText: 'Тёплые пледы из натуральной шерсти',
  productCount: 2,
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

const emptyRoot: AdminCategory = {
  id: 'u1',
  parentId: null,
  slug: 'ukrasheniya',
  name: 'Украшения',
  path: '/ukrasheniya/',
  depth: 0,
  position: 1,
  isActive: false,
  seoTitle: null,
  seoDescription: null,
  heroText: null,
  productCount: 0,
  children: [],
};

const tree = [dom, emptyRoot];

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CategoriesPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  listMock.mockResolvedValue(tree);
  createMock.mockResolvedValue({
    id: 'new-1',
    parentId: 'k1',
    slug: 'svetilniki',
    name: 'Светильники',
    path: '/dom/svetilniki/',
    depth: 1,
    position: 1,
    isActive: true,
    seoTitle: null,
    seoDescription: null,
    heroText: null,
    productCount: 0,
    children: [],
  });
  updateMock.mockResolvedValue({ ...pledy, name: 'Пледы и покрывала' });
  deleteMock.mockResolvedValue(undefined);
});

describe('CategoriesPage', () => {
  it('показывает дерево, пути и число товаров', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Дом' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Пледы' })).toBeInTheDocument();
    expect(screen.getByText('/dom/pledy/ · товаров: 2')).toBeInTheDocument();
    expect(screen.getByText('/dom/ · товаров: 0')).toBeInTheDocument();
  });

  it('создаёт категорию с именем и родителем без ручного адреса', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Дом' });

    expect(screen.queryByLabelText('Адрес новой категории')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Название новой категории'), {
      target: { value: '  Светильники  ' },
    });
    fireEvent.change(screen.getByLabelText('Родитель новой категории'), {
      target: { value: 'k1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Создать категорию' }));

    await waitFor(() =>
      expect(createMock).toHaveBeenCalledWith({
        name: 'Светильники',
        parentId: 'k1',
      }),
    );
  });

  it('пустое имя не отправляется в API', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Дом' });

    fireEvent.click(screen.getByRole('button', { name: 'Создать категорию' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Название: минимум 2 символа');
    expect(createMock).not.toHaveBeenCalled();
  });

  it('переименование отправляет только изменённое поле', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Пледы' });

    fireEvent.click(screen.getByRole('button', { name: 'Изменить Пледы' }));
    fireEvent.change(screen.getByLabelText('Название: Пледы'), {
      target: { value: 'Пледы и покрывала' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(updateMock).toHaveBeenCalledWith('c1', { name: 'Пледы и покрывала' }),
    );
  });

  it('перенос в другой раздел и родитель без собственного поддерева', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Дом' });

    fireEvent.click(screen.getByRole('button', { name: 'Изменить Дом' }));
    const domParent = screen.getByLabelText('Родитель: Дом');
    expect(within(domParent).queryByRole('option', { name: '— Пледы' })).toBeNull();
    expect(within(domParent).getByRole('option', { name: 'Украшения' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Изменить Дом' }));

    fireEvent.click(screen.getByRole('button', { name: 'Изменить Пледы' }));
    fireEvent.change(screen.getByLabelText('Родитель: Пледы'), {
      target: { value: 'u1' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(updateMock).toHaveBeenCalledWith('c1', { parentId: 'u1' }));
  });

  it('409 CATEGORY_NOT_EMPTY показывается в строке, категория остаётся', async () => {
    deleteMock.mockRejectedValue(new Error('В категории есть товары или подкатегории'));
    renderPage();
    await screen.findByRole('heading', { name: 'Пледы' });

    fireEvent.click(screen.getByRole('button', { name: 'Удалить Пледы' }));
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить удаление' }));

    expect(
      await screen.findByText('В категории есть товары или подкатегории'),
    ).toBeInTheDocument();
    expect(deleteMock).toHaveBeenCalledWith('c1');
    expect(screen.getByRole('heading', { name: 'Пледы' })).toBeInTheDocument();
  });

  it('пустую категорию удаляет после подтверждения', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Украшения' });

    fireEvent.click(screen.getByRole('button', { name: 'Удалить Украшения' }));
    fireEvent.click(screen.getByRole('button', { name: 'Подтвердить удаление' }));

    await waitFor(() => expect(deleteMock).toHaveBeenCalledWith('u1'));
  });

  it('скрытая категория помечена бейджем «скрыта»', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Украшения' });

    expect(screen.getByText('скрыта')).toBeInTheDocument();
  });

  it('создаёт категорию с витринными полями и снятым флагом видимости', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Дом' });

    fireEvent.change(screen.getByLabelText('Название новой категории'), {
      target: { value: 'Светильники' },
    });
    fireEvent.click(screen.getByLabelText('Показывать новую категорию на витрине'));
    fireEvent.change(screen.getByLabelText('SEO-заголовок новой категории'), {
      target: { value: 'Светильники ручной работы' },
    });
    fireEvent.change(screen.getByLabelText('SEO-описание новой категории'), {
      target: { value: 'Лампы и абажуры' },
    });
    fireEvent.change(screen.getByLabelText('Текст новой категории'), {
      target: { value: 'Свет для дома' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Создать категорию' }));

    await waitFor(() =>
      expect(createMock).toHaveBeenCalledWith({
        name: 'Светильники',
        isActive: false,
        seoTitle: 'Светильники ручной работы',
        seoDescription: 'Лампы и абажуры',
        heroText: 'Свет для дома',
      }),
    );
  });

  it('правка отправляет снятый флаг видимости и новые тексты страницы', async () => {
    renderPage();
    await screen.findByRole('heading', { name: 'Дом' });

    fireEvent.click(screen.getByRole('button', { name: 'Изменить Дом' }));
    fireEvent.click(screen.getByLabelText('Витрина: Дом'));
    fireEvent.change(screen.getByLabelText('SEO-заголовок: Дом'), {
      target: { value: 'Товары для дома' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() =>
      expect(updateMock).toHaveBeenCalledWith('k1', {
        isActive: false,
        seoTitle: 'Товары для дома',
      }),
    );
  });
});
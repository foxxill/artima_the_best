import { describe, expect, it, vi } from 'vitest';
import type { SearchProjection } from '../../search/index.js';
import type { CatalogService } from './catalog.service.js';
import type { Category } from '../domain/category.entity.js';
import type {
  CategoryRepository,
  CreateCategoryData,
  UpdateCategoryTreeData,
} from '../domain/category.repository.js';
import type { ProductRepository } from '../domain/product.repository.js';
import { AdminCategoryService } from './admin-category.service.js';

function category(partial: Partial<Category> & Pick<Category, 'id' | 'slug' | 'name'>): Category {
  return {
    parentId: null,
    path: `/${partial.slug}/`,
    depth: 0,
    position: 0,
    isActive: true,
    seoTitle: null,
    seoDescription: null,
    heroText: null,
    ...partial,
  };
}

const dom = category({ id: 'k1', slug: 'dom', name: 'Дом' });
const pledy = category({
  id: 'c1',
  parentId: 'k1',
  slug: 'pledy',
  name: 'Пледы',
  path: '/dom/pledy/',
  depth: 1,
});

interface Stubs {
  categories?: Partial<CategoryRepository>;
  products?: Partial<ProductRepository>;
  projection?: Partial<SearchProjection>;
  catalog?: Partial<CatalogService>;
}

function build(stubs: Stubs = {}) {
  const categories = {
    findAll: vi.fn(async () => [dom, pledy]),
    findById: vi.fn(async () => pledy),
    findBySlug: vi.fn(async () => pledy),
    create: vi.fn(async (data: CreateCategoryData) => ({
      id: 'new-1',
      parentId: data.parentId,
      slug: data.slug,
      name: data.name,
      path: data.path,
      depth: data.depth,
      position: data.position,
    })),
    updateTree: vi.fn(async (id: string, data: UpdateCategoryTreeData) => ({
      id,
      parentId: data.parentId,
      slug: id === 'k1' ? 'dom' : 'pledy',
      name: data.name,
      path: data.path,
      depth: data.depth,
      position: data.position,
    })),
    countAttributeDefinitions: vi.fn(async () => 0),
    delete: vi.fn(async () => true),
    ...stubs.categories,
  };
  const products = {
    countByCategoryIds: vi.fn(async (ids: readonly string[]) =>
      new Map(ids.map((id) => [id, id === 'c1' ? 2 : 0])),
    ),
    listIdsByCategoryIds: vi.fn(async () => ['p1']),
    ...stubs.products,
  };
  const projection = {
    applyCategories: vi.fn(async () => undefined),
    removeCategories: vi.fn(async () => undefined),
    ...stubs.projection,
  };
  const catalog = {
    refreshSearch: vi.fn(async () => undefined),
    ...stubs.catalog,
  };

  const service = new AdminCategoryService(
    categories as unknown as CategoryRepository,
    products as unknown as ProductRepository,
    projection as unknown as SearchProjection,
    catalog as unknown as CatalogService,
  );
  return { service, categories, products, projection, catalog };
}

describe('AdminCategoryService.list', () => {
  it('строит дерево и добавляет число товаров каждой категории', async () => {
    const { service, products } = build();

    const tree = await service.list();

    expect(products.countByCategoryIds).toHaveBeenCalledWith(['k1', 'c1']);
    expect(tree).toHaveLength(1);
    expect(tree[0]).toMatchObject({ id: 'k1', productCount: 0 });
    expect(tree[0]?.children[0]).toMatchObject({ id: 'c1', productCount: 2 });
  });
});

describe('AdminCategoryService.create', () => {
  it('строит slug из названия, добавляет суффикс при занятости и считает путь', async () => {
    const { service, categories, projection } = build();

    const created = await service.create({ name: 'Пледы', parentId: 'k1' });

    expect(categories.create).toHaveBeenCalledWith({
      slug: 'pledy-2',
      name: 'Пледы',
      parentId: 'k1',
      path: '/dom/pledy-2/',
      depth: 1,
      position: 1,
      isActive: true,
      seoTitle: null,
      seoDescription: null,
      heroText: null,
    });
    expect(created).toMatchObject({ slug: 'pledy-2', path: '/dom/pledy-2/', productCount: 0 });
    expect(projection.applyCategories).toHaveBeenCalledWith([
      { slug: 'dom', path: '/dom/', name: 'Дом', isActive: true, position: 0 },
      { slug: 'pledy', path: '/dom/pledy/', name: 'Пледы', isActive: true, position: 0 },
    ]);
  });

  it('явный занятый slug — 409 SLUG_TAKEN без записи в БД', async () => {
    const { service, categories } = build();

    await expect(service.create({ name: 'Пледы', slug: 'pledy' })).rejects.toMatchObject({
      code: 'SLUG_TAKEN',
      httpStatus: 409,
    });
    expect(categories.create).not.toHaveBeenCalled();
  });

  it('неизвестный родитель — 404 CATEGORY_NOT_FOUND', async () => {
    const { service, categories } = build();

    await expect(service.create({ name: 'Новое', parentId: 'missing' })).rejects.toMatchObject({
      code: 'CATEGORY_NOT_FOUND',
      httpStatus: 404,
    });
    expect(categories.create).not.toHaveBeenCalled();
  });

  it('ошибка проекции поиска не ломает создание категории', async () => {
    const { service } = build({
      projection: {
        applyCategories: vi.fn(async () => {
          throw new Error('search down');
        }),
      },
    });

    await expect(service.create({ name: 'Новое' })).resolves.toMatchObject({ slug: 'novoe' });
  });
});

describe('AdminCategoryService.update', () => {
  it('переименование пересобирает снимок категорий и документы товаров', async () => {
    const { service, categories, products, projection, catalog } = build();

    const updated = await service.update('c1', { name: 'Пледы и покрывала' });

    expect(categories.updateTree).toHaveBeenCalledWith(
      'c1',
      {
        name: 'Пледы и покрывала',
        parentId: 'k1',
        position: 0,
        path: '/dom/pledy/',
        depth: 1,
        isActive: true,
        seoTitle: null,
        seoDescription: null,
        heroText: null,
      },
      [],
    );
    expect(projection.applyCategories).toHaveBeenCalled();
    expect(products.listIdsByCategoryIds).toHaveBeenCalledWith(['c1']);
    expect(catalog.refreshSearch).toHaveBeenCalledWith(['p1']);
    expect(updated).toMatchObject({ name: 'Пледы и покрывала', productCount: 2 });
  });

  it('перенос пересчитывает path/depth всего поддерева одной транзакцией', async () => {
    const a = category({ id: 'a', slug: 'a', name: 'А' });
    const b = category({ id: 'b', parentId: 'a', slug: 'b', name: 'Б', path: '/a/b/', depth: 1 });
    const c = category({
      id: 'c',
      parentId: 'b',
      slug: 'c',
      name: 'В',
      path: '/a/b/c/',
      depth: 2,
    });
    const { service, categories } = build({
      categories: { findAll: vi.fn(async () => [a, b, c]) },
    });

    await service.update('b', { parentId: null });

    expect(categories.updateTree).toHaveBeenCalledWith(
      'b',
      {
        name: 'Б',
        parentId: null,
        position: 0,
        path: '/b/',
        depth: 0,
        isActive: true,
        seoTitle: null,
        seoDescription: null,
        heroText: null,
      },
      [{ id: 'c', path: '/b/c/', depth: 1 }],
    );
  });

  it('перенос в собственного потомка — 409 CATEGORY_CYCLE', async () => {
    const a = category({ id: 'a', slug: 'a', name: 'А' });
    const b = category({ id: 'b', parentId: 'a', slug: 'b', name: 'Б', path: '/a/b/', depth: 1 });
    const { service, categories } = build({
      categories: { findAll: vi.fn(async () => [a, b]) },
    });

    await expect(service.update('a', { parentId: 'b' })).rejects.toMatchObject({
      code: 'CATEGORY_CYCLE',
      httpStatus: 409,
    });
    expect(categories.updateTree).not.toHaveBeenCalled();
  });

  it('смена порядка обновляет снимок категорий, но не документы товаров', async () => {
    const { service, projection, catalog } = build();

    await service.update('c1', { position: 3 });

    expect(projection.applyCategories).toHaveBeenCalled();
    expect(catalog.refreshSearch).not.toHaveBeenCalled();
  });

  it('скрытие категории обновляет снимок search без пересчёта документов товаров', async () => {
    const { service, categories, projection, catalog } = build();

    await service.update('c1', { isActive: false });

    expect(categories.updateTree).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({ isActive: false }),
      [],
    );
    expect(projection.applyCategories).toHaveBeenCalled();
    expect(catalog.refreshSearch).not.toHaveBeenCalled();
  });

  it('неизвестная категория — 404 CATEGORY_NOT_FOUND', async () => {
    const { service } = build();

    await expect(service.update('missing', { name: 'Новое имя' })).rejects.toMatchObject({
      code: 'CATEGORY_NOT_FOUND',
      httpStatus: 404,
    });
  });
});

describe('AdminCategoryService.delete', () => {
  it('категорию с детьми удалить нельзя — 409 CATEGORY_NOT_EMPTY', async () => {
    const { service, categories } = build();

    await expect(service.delete('k1')).rejects.toMatchObject({
      code: 'CATEGORY_NOT_EMPTY',
      httpStatus: 409,
    });
    expect(categories.delete).not.toHaveBeenCalled();
  });

  it('категорию с товарами удалить нельзя — 409 CATEGORY_NOT_EMPTY', async () => {
    const { service, categories } = build();

    await expect(service.delete('c1')).rejects.toMatchObject({
      code: 'CATEGORY_NOT_EMPTY',
      httpStatus: 409,
    });
    expect(categories.delete).not.toHaveBeenCalled();
  });

  it('категорию со словарём характеристик удалить нельзя — 409 CATEGORY_NOT_EMPTY', async () => {
    const { service, categories } = build({
      products: { countByCategoryIds: vi.fn(async () => new Map<string, number>()) },
      categories: { countAttributeDefinitions: vi.fn(async () => 2) },
    });

    await expect(service.delete('c1')).rejects.toMatchObject({
      code: 'CATEGORY_NOT_EMPTY',
      httpStatus: 409,
    });
    expect(categories.delete).not.toHaveBeenCalled();
  });

  it('пустая категория удаляется и уходит из фильтра поиска', async () => {
    const { service, categories, projection } = build({
      products: { countByCategoryIds: vi.fn(async () => new Map<string, number>()) },
    });

    await service.delete('c1');

    expect(categories.delete).toHaveBeenCalledWith('c1');
    expect(projection.removeCategories).toHaveBeenCalledWith(['pledy']);
  });

  it('неизвестная категория — 404 CATEGORY_NOT_FOUND', async () => {
    const { service } = build();

    await expect(service.delete('missing')).rejects.toMatchObject({
      code: 'CATEGORY_NOT_FOUND',
      httpStatus: 404,
    });
  });
});
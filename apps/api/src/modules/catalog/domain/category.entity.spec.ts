import { describe, expect, it } from 'vitest';
import { buildCategoryTree, visibleCategories, type Category } from './category.entity.js';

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

describe('buildCategoryTree', () => {
  it('собирает дерево и сортирует по position, затем по имени', () => {
    const tree = buildCategoryTree([
      category({ id: '2', parentId: '1', slug: 'tekstil', name: 'Текстиль', position: 1, depth: 1 }),
      category({ id: '1', slug: 'dom', name: 'Дом' }),
      category({ id: '3', parentId: '1', slug: 'dekor', name: 'Декор', position: 0, depth: 1 }),
      category({ id: '4', slug: 'ukrasheniya', name: 'Украшения' }),
    ]);

    expect(tree.map((node) => node.slug)).toEqual(['dom', 'ukrasheniya']);
    expect(tree[0]?.children.map((node) => node.slug)).toEqual(['dekor', 'tekstil']);
  });

  it('категорию с потерянным родителем поднимает в корень, а не теряет', () => {
    const tree = buildCategoryTree([
      category({ id: '1', parentId: 'missing', slug: 'pledy', name: 'Пледы' }),
    ]);

    expect(tree.map((node) => node.slug)).toEqual(['pledy']);
  });
});

describe('visibleCategories', () => {
  it('скрытая категория скрывает всё поддерево', () => {
    const visible = visibleCategories([
      category({ id: '1', slug: 'dom', name: 'Дом', isActive: false }),
      category({ id: '2', parentId: '1', slug: 'pledy', name: 'Пледы', depth: 1 }),
      category({ id: '3', slug: 'odezhda', name: 'Одежда' }),
    ]);

    expect(visible.map((item) => item.slug)).toEqual(['odezhda']);
  });

  it('скрытый ребёнок не влияет на видимость соседей', () => {
    const visible = visibleCategories([
      category({ id: '1', slug: 'dom', name: 'Дом' }),
      category({ id: '2', parentId: '1', slug: 'pledy', name: 'Пледы', depth: 1 }),
      category({ id: '3', parentId: '1', slug: 'svechi', name: 'Свечи', depth: 1, isActive: false }),
    ]);

    expect(visible.map((item) => item.slug)).toEqual(['dom', 'pledy']);
  });

  it('категория с потерянным родителем не показывается', () => {
    const visible = visibleCategories([
      category({ id: '1', parentId: 'missing', slug: 'pledy', name: 'Пледы', depth: 1 }),
    ]);

    expect(visible).toEqual([]);
  });
});

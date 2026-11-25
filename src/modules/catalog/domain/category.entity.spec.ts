import { describe, expect, it } from 'vitest';
import { buildCategoryTree, type Category } from './category.entity.js';

const base: Omit<Category, 'id' | 'parentId' | 'slug' | 'name' | 'path' | 'depth' | 'position'> = {};

function category(partial: Partial<Category> & Pick<Category, 'id' | 'slug' | 'name'>): Category {
  return {
    ...base,
    parentId: null,
    path: `/${partial.slug}/`,
    depth: 0,
    position: 0,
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

import { describe, expect, it } from 'vitest';
import type { Category } from './category.entity.js';
import {
  assertCategoryMoveAllowed,
  buildCategoryPath,
  categoryDepth,
  collectSubtree,
  nextSiblingPosition,
  rebuildSubtreePaths,
} from './category-tree.js';

function category(
  partial: Partial<Category> & Pick<Category, 'id' | 'slug' | 'name'>,
): Category {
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

const root = category({ id: 'a', slug: 'dom', name: 'Дом' });
const child = category({
  id: 'b',
  parentId: 'a',
  slug: 'tekstil',
  name: 'Текстиль',
  path: '/dom/tekstil/',
  depth: 1,
});
const grandchild = category({
  id: 'c',
  parentId: 'b',
  slug: 'pledy',
  name: 'Пледы',
  path: '/dom/tekstil/pledy/',
  depth: 2,
});
const other = category({ id: 'd', slug: 'ukrasheniya', name: 'Украшения', position: 1 });
const tree = [root, child, grandchild, other];

describe('buildCategoryPath и categoryDepth', () => {
  it('корень получает /slug/, ребёнок — путь родителя + slug/', () => {
    expect(buildCategoryPath(null, 'dom')).toBe('/dom/');
    expect(buildCategoryPath(root, 'tekstil')).toBe('/dom/tekstil/');
    expect(categoryDepth(null)).toBe(0);
    expect(categoryDepth(child)).toBe(2);
  });
});

describe('collectSubtree', () => {
  it('возвращает категорию и всех потомков, но не соседей', () => {
    expect(collectSubtree(tree, 'a').map((item) => item.id)).toEqual(['a', 'b', 'c']);
    expect(collectSubtree(tree, 'b').map((item) => item.id)).toEqual(['b', 'c']);
    expect(collectSubtree(tree, 'missing')).toEqual([]);
  });
});

describe('assertCategoryMoveAllowed', () => {
  it('разрешает перенос в корень и в чужую ветку', () => {
    expect(() => assertCategoryMoveAllowed(tree, 'a', null)).not.toThrow();
    expect(() => assertCategoryMoveAllowed(tree, 'a', 'd')).not.toThrow();
  });

  it('запрещает перенос в себя и в своего потомка кодом CATEGORY_CYCLE', () => {
    expect(() => assertCategoryMoveAllowed(tree, 'a', 'a')).toThrowError(
      expect.objectContaining({ code: 'CATEGORY_CYCLE', httpStatus: 409 }),
    );
    expect(() => assertCategoryMoveAllowed(tree, 'a', 'c')).toThrowError(
      expect.objectContaining({ code: 'CATEGORY_CYCLE', httpStatus: 409 }),
    );
  });
});

describe('rebuildSubtreePaths', () => {
  it('пересчитывает путь и глубину всей ветки после переноса к другому родителю', () => {
    const updates = rebuildSubtreePaths(tree, child, other);

    expect(updates).toEqual([
      { id: 'b', path: '/ukrasheniya/tekstil/', depth: 1 },
      { id: 'c', path: '/ukrasheniya/tekstil/pledy/', depth: 2 },
    ]);
  });

  it('перенос в корень укорачивает пути потомков', () => {
    const updates = rebuildSubtreePaths(tree, child, null);

    expect(updates).toEqual([
      { id: 'b', path: '/tekstil/', depth: 0 },
      { id: 'c', path: '/tekstil/pledy/', depth: 1 },
    ]);
  });
});

describe('nextSiblingPosition', () => {
  it('ставит в конец списка соседей и считает отдельно для каждого родителя', () => {
    expect(nextSiblingPosition([], null)).toBe(0);
    expect(nextSiblingPosition(tree, null)).toBe(2);
    expect(nextSiblingPosition(tree, 'a')).toBe(1);
  });
});
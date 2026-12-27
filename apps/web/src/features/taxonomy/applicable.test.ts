import { describe, expect, it } from 'vitest';
import type { Category, PublicTaxonomyDefinition } from '../../api/types';
import { findCategoryPlacement, selectApplicableDefinitions } from './applicable';

function category(
  partial: Partial<Category> & Pick<Category, 'id' | 'slug' | 'name' | 'path'>,
): Category {
  return {
    parentId: null,
    depth: 0,
    position: 0,
    isActive: true,
    seoTitle: null,
    seoDescription: null,
    heroText: null,
    children: [],
    ...partial,
  };
}

function definition(
  partial: Partial<PublicTaxonomyDefinition> &
    Pick<PublicTaxonomyDefinition, 'id' | 'categoryId' | 'code' | 'type'>,
): PublicTaxonomyDefinition {
  return {
    name: partial.code,
    help: null,
    unit: null,
    isRequired: false,
    isFilterable: false,
    includeDescendants: true,
    position: 0,
    options: [],
    ...partial,
  };
}

const root = category({
  id: 'cat-root',
  slug: 'odezhda',
  name: 'Одежда',
  path: '/odezhda/',
  children: [
    category({
      id: 'cat-child',
      slug: 'futbolki',
      name: 'Футболки',
      path: '/odezhda/futbolki/',
      parentId: 'cat-root',
      depth: 1,
      children: [
        category({
          id: 'cat-leaf',
          slug: 'belye',
          name: 'Белые',
          path: '/odezhda/futbolki/belye/',
          parentId: 'cat-child',
          depth: 2,
        }),
      ],
    }),
  ],
});
const tree = [root, category({ id: 'cat-dom', slug: 'dom', name: 'Дом', path: '/dom/' })];

const rootMaterial = definition({
  id: 'd-root-material',
  categoryId: 'cat-root',
  code: 'material',
  type: 'MULTISELECT',
  position: 1,
});
const childMaterial = definition({
  id: 'd-child-material',
  categoryId: 'cat-child',
  code: 'material',
  type: 'SELECT',
  position: 0,
});
const rootSize = definition({
  id: 'd-root-size',
  categoryId: 'cat-root',
  code: 'razmer',
  type: 'SELECT',
  includeDescendants: false,
  position: 2,
});
const domWeight = definition({
  id: 'd-dom-weight',
  categoryId: 'cat-dom',
  code: 'ves',
  type: 'NUMBER',
  unit: 'кг',
});

describe('findCategoryPlacement', () => {
  it('находит категорию на любой глубине и отдаёт путь', () => {
    expect(findCategoryPlacement(tree, 'cat-leaf')).toEqual({
      id: 'cat-leaf',
      path: '/odezhda/futbolki/belye/',
    });
    expect(findCategoryPlacement(tree, 'nope')).toBeUndefined();
  });
});

describe('selectApplicableDefinitions', () => {
  it('лист получает наследованные определения и перекрывает код ближайшим', () => {
    const applicable = selectApplicableDefinitions(
      [rootMaterial, childMaterial, rootSize, domWeight],
      tree,
      'cat-leaf',
    );

    expect(applicable.map((item) => `${item.code}:${item.id}`)).toEqual([
      'material:d-child-material',
    ]);
  });

  it('includeDescendants=false не уходит в поддерево, но работает в своей категории', () => {
    const leaf = selectApplicableDefinitions([rootSize], tree, 'cat-leaf');
    expect(leaf).toEqual([]);

    const own = selectApplicableDefinitions([rootSize], tree, 'cat-root');
    expect(own.map((item) => item.code)).toEqual(['razmer']);
  });

  it('определения чужой ветки и неактивные категории не подмешиваются', () => {
    const applicable = selectApplicableDefinitions([rootMaterial, domWeight], tree, 'cat-child');

    expect(applicable.map((item) => item.code)).toEqual(['material']);
  });

  it('неизвестная категория — пустой список', () => {
    expect(selectApplicableDefinitions([rootMaterial], tree, 'nope')).toEqual([]);
  });

  it('порядок — положение в словаре, затем код', () => {
    const first = definition({
      id: 'd-a',
      categoryId: 'cat-child',
      code: 'cvet',
      type: 'TEXT',
      position: 1,
    });
    const second = definition({
      id: 'd-b',
      categoryId: 'cat-child',
      code: 'brend',
      type: 'TEXT',
      position: 0,
    });

    const applicable = selectApplicableDefinitions([first, second], tree, 'cat-child');

    expect(applicable.map((item) => item.code)).toEqual(['brend', 'cvet']);
  });
});

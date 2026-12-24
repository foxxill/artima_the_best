import type { Category } from '../../api/types';

export interface CategoryOption {
  readonly id: string;
  readonly name: string;
  readonly depth: number;
}

/** Плоский список для `<select>`: дерево категорий маленькое, отдельный запрос не нужен. */
export function flattenCategories(
  nodes: readonly Category[],
  depth = 0,
): CategoryOption[] {
  return nodes.flatMap((node) => [
    { id: node.id, name: node.name, depth },
    ...flattenCategories(node.children, depth + 1),
  ]);
}

/** Короткие подписи верхних групп: полные названия не помещаются в рейл и шапку. */
const SHORT_CATEGORY_NAMES: Readonly<Record<string, string>> = {
  odezhda: 'Одежда',
  aksessuary: 'Аксессуары',
  dom: 'Дом и объекты',
  'art-print': 'Искусство и печать',
  kollektsionnoe: 'Коллекционное',
  personalizaciya: 'Кастом и персонализация',
};

export function shortCategoryName(category: {
  readonly slug: string;
  readonly name: string;
}): string {
  return SHORT_CATEGORY_NAMES[category.slug] ?? category.name;
}

/** Поиск узла по slug на любой глубине. */
export function findCategory(
  nodes: readonly Category[],
  slug: string,
): Category | undefined {
  for (const node of nodes) {
    if (node.slug === slug) {
      return node;
    }
    const found = findCategory(node.children, slug);
    if (found) {
      return found;
    }
  }
  return undefined;
}

/** Верхний раздел, внутри которого находится slug (включая сам раздел). */
export function findTopAncestor(
  nodes: readonly Category[],
  slug: string,
): Category | undefined {
  return nodes.find((node) => findCategory([node], slug) !== undefined);
}

/** Подкатегории выбранного раздела: для чипов второго уровня. */
export function subcategoriesOf(
  nodes: readonly Category[],
  selected?: string,
): readonly Category[] {
  if (!selected) {
    return [];
  }
  return findTopAncestor(nodes, selected)?.children ?? [];
}

/** Активен ли чип подкатегории, если выбран её потомок. */
export function categoryContains(node: Category, slug: string): boolean {
  return findCategory([node], slug) !== undefined;
}

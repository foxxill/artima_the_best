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

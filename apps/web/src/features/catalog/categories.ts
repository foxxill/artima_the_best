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

import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { Category } from './category.entity.js';

/** Материализованный путь категории: `/roditel/rebenok/`, у корня — `/slug/`. */
export function buildCategoryPath(parent: Pick<Category, 'path'> | null, slug: string): string {
  return parent ? `${parent.path}${slug}/` : `/${slug}/`;
}

/** Глубина: корень — 0, ребёнок — на единицу глубже родителя. */
export function categoryDepth(parent: Pick<Category, 'depth'> | null): number {
  return parent ? parent.depth + 1 : 0;
}

/** Категория и все её потомки (порядок обхода — от корня вниз). */
export function collectSubtree(categories: readonly Category[], rootId: string): Category[] {
  const childrenByParent = new Map<string, Category[]>();
  for (const category of categories) {
    if (category.parentId === null) {
      continue;
    }
    const list = childrenByParent.get(category.parentId) ?? [];
    list.push(category);
    childrenByParent.set(category.parentId, list);
  }

  const root = categories.find((category) => category.id === rootId);
  if (!root) {
    return [];
  }

  const result: Category[] = [];
  const queue: Category[] = [root];
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) {
      break;
    }
    result.push(current);
    queue.push(...(childrenByParent.get(current.id) ?? []));
  }
  return result;
}

/** Перенос в себя или своего потомка сделал бы дерево цикличным — `409 CATEGORY_CYCLE`. */
export function assertCategoryMoveAllowed(
  categories: readonly Category[],
  categoryId: string,
  nextParentId: string | null,
): void {
  if (nextParentId === null) {
    return;
  }
  if (nextParentId === categoryId) {
    throw DomainError.conflict(
      'CATEGORY_CYCLE',
      'Категорию нельзя перенести в саму себя',
      { categoryId },
    );
  }
  const subtreeIds = new Set(collectSubtree(categories, categoryId).map((category) => category.id));
  if (subtreeIds.has(nextParentId)) {
    throw DomainError.conflict(
      'CATEGORY_CYCLE',
      'Категорию нельзя перенести в собственного потомка',
      { categoryId, parentId: nextParentId },
    );
  }
}

export interface CategoryPathUpdate {
  readonly id: string;
  readonly path: string;
  readonly depth: number;
}

/**
 * Пересчитывает `path` и `depth` для категории и всего её поддерева после переноса.
 * Первый элемент результата — сама категория, остальные — её потомки.
 */
export function rebuildSubtreePaths(
  categories: readonly Category[],
  root: Category,
  nextParent: Category | null,
): CategoryPathUpdate[] {
  const subtree = collectSubtree(categories, root.id);
  const rootPath = buildCategoryPath(nextParent, root.slug);
  const rootDepth = categoryDepth(nextParent);
  const pathById = new Map<string, { path: string; depth: number }>([
    [root.id, { path: rootPath, depth: rootDepth }],
  ]);

  const updates: CategoryPathUpdate[] = [{ id: root.id, path: rootPath, depth: rootDepth }];
  for (const node of subtree) {
    if (node.id === root.id) {
      continue;
    }
    const parent = node.parentId ? pathById.get(node.parentId) : undefined;
    const path = parent ? `${parent.path}${node.slug}/` : `/${node.slug}/`;
    const depth = parent ? parent.depth + 1 : 0;
    pathById.set(node.id, { path, depth });
    updates.push({ id: node.id, path, depth });
  }
  return updates;
}

/** Позиция новой категории по умолчанию — в конец списка соседей. */
export function nextSiblingPosition(
  categories: readonly Category[],
  parentId: string | null,
): number {
  let max = -1;
  for (const category of categories) {
    if (category.parentId === parentId && category.position > max) {
      max = category.position;
    }
  }
  return max + 1;
}
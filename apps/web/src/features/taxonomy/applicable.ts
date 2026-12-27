import type { Category, PublicTaxonomyDefinition } from '../../api/types';

/** Место категории в дереве: `id` — свои определения, `path` — наследование. */
export interface CategoryPlacement {
  readonly id: string;
  readonly path: string;
}

/** Поиск категории по id на любой глубине: нужен её путь для правила наследования. */
export function findCategoryPlacement(
  nodes: readonly Category[],
  categoryId: string,
): CategoryPlacement | undefined {
  for (const node of nodes) {
    if (node.id === categoryId) {
      return { id: node.id, path: node.path };
    }
    const found = findCategoryPlacement(node.children, categoryId);
    if (found) {
      return found;
    }
  }
  return undefined;
}

/**
 * Определения, применимые к категории товара. Зеркало серверного правила (этап 1.2):
 * свои + унаследованные при `includeDescendants`, ближайшее к товару перекрывает
 * предка с тем же кодом. Отличие от сервера одно: сервер уже отфильтровал скрытые
 * определения, а здесь словарь публичный и активный по построению.
 */
export function selectApplicableDefinitions(
  definitions: readonly PublicTaxonomyDefinition[],
  categories: readonly Category[],
  categoryId: string,
): PublicTaxonomyDefinition[] {
  const placement = findCategoryPlacement(categories, categoryId);
  if (!placement) {
    return [];
  }

  const paths = collectPaths(categories);
  // Порядок как на сервере: от корня к листу, поэтому глубокое определение пишется позже.
  const ordered = [...definitions].sort(
    (left, right) => pathOf(paths, left) - pathOf(paths, right),
  );

  const applicable = new Map<string, PublicTaxonomyDefinition>();
  for (const definition of ordered) {
    const path = paths.get(definition.categoryId) ?? '';
    const own = definition.categoryId === placement.id;
    const inherited =
      definition.includeDescendants &&
      path.length > 0 &&
      placement.path !== path &&
      placement.path.startsWith(path);
    if (own || inherited) {
      applicable.set(definition.code, definition);
    }
  }

  return [...applicable.values()].sort(
    (left, right) => left.position - right.position || left.code.localeCompare(right.code),
  );
}

function collectPaths(
  nodes: readonly Category[],
  paths = new Map<string, string>(),
): Map<string, string> {
  for (const node of nodes) {
    paths.set(node.id, node.path);
    collectPaths(node.children, paths);
  }
  return paths;
}

/** Длина пути: сервер сравнивает именно её (категории одной глубины почти равны). */
function pathOf(paths: ReadonlyMap<string, string>, definition: PublicTaxonomyDefinition): number {
  return (paths.get(definition.categoryId) ?? '').length;
}

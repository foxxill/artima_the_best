export interface Category {
  readonly id: string;
  readonly parentId: string | null;
  readonly slug: string;
  readonly name: string;
  /** Материализованный путь со слэшами по краям: `/dom-i-interer/tekstil/pledy/`. */
  readonly path: string;
  readonly depth: number;
  readonly position: number;
}

export interface CategoryNode extends Category {
  children: CategoryNode[];
}

/** Дерево строится в памяти: категорий в MVP десятки, отдельный рекурсивный SQL не нужен. */
export function buildCategoryTree(categories: readonly Category[]): CategoryNode[] {
  const nodes = new Map<string, CategoryNode>();
  for (const category of categories) {
    nodes.set(category.id, { ...category, children: [] });
  }

  const roots: CategoryNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId ? nodes.get(node.parentId) : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }

  sortTree(roots);
  return roots;
}

function sortTree(nodes: CategoryNode[]): void {
  nodes.sort((left, right) => left.position - right.position || left.name.localeCompare(right.name));
  for (const node of nodes) {
    sortTree(node.children);
  }
}

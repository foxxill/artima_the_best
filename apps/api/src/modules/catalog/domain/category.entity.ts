export interface Category {
  readonly id: string;
  readonly parentId: string | null;
  readonly slug: string;
  readonly name: string;
  /** Материализованный путь со слэшами по краям: `/dom-i-interer/tekstil/pledy/`. */
  readonly path: string;
  readonly depth: number;
  readonly position: number;
  /** Видимость на витрине (`false` — раздел скрыт, в меню и таксономию не попадает). */
  readonly isActive: boolean;
  /** Тексты страницы категории (`PUB-03`); заполняются админкой с этапа 1.2. */
  readonly seoTitle: string | null;
  readonly seoDescription: string | null;
  readonly heroText: string | null;
}

export interface CategoryNode extends Category {
  children: CategoryNode[];
}

/**
 * Категории витрины: активные и без скрытых предков (скрытая ветка не «всплывает»
 * в корень). Сироты и циклы считаются невидимыми.
 */
export function visibleCategories(categories: readonly Category[]): Category[] {
  const byId = new Map(categories.map((category) => [category.id, category]));
  const memo = new Map<string, boolean>();

  const isVisible = (category: Category): boolean => {
    const cached = memo.get(category.id);
    if (cached !== undefined) {
      return cached;
    }
    if (!category.isActive) {
      memo.set(category.id, false);
      return false;
    }
    const parent = category.parentId === null ? null : byId.get(category.parentId);
    if (category.parentId === null) {
      memo.set(category.id, true);
      return true;
    }
    const visible = parent !== undefined && parent !== null && isVisible(parent);
    memo.set(category.id, visible);
    return visible;
  };

  return categories.filter((category) => isVisible(category));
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

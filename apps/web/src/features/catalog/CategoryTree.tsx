import type { Category } from '../../api/types';

interface CategoryTreeProps {
  readonly nodes: readonly Category[];
  readonly selected?: string;
  readonly onSelect: (slug: string | undefined) => void;
}

export function CategoryTree({ nodes, selected, onSelect }: CategoryTreeProps) {
  return (
    <ul className="space-y-1 text-sm">
      <li>
        <button
          type="button"
          onClick={() => onSelect(undefined)}
          className={buttonClass(selected === undefined)}
        >
          Все категории
        </button>
      </li>
      {nodes.map((node) => (
        <CategoryBranch
          key={node.id}
          node={node}
          selected={selected}
          onSelect={onSelect}
          depth={0}
        />
      ))}
    </ul>
  );
}

interface BranchProps {
  readonly node: Category;
  readonly selected?: string;
  readonly onSelect: (slug: string | undefined) => void;
  readonly depth: number;
}

function CategoryBranch({ node, selected, onSelect, depth }: BranchProps) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(node.slug)}
        style={{ paddingLeft: `${depth * 12}px` }}
        className={buttonClass(selected === node.slug)}
      >
        {node.name}
      </button>
      {node.children.length > 0 ? (
        <ul className="mt-1 space-y-1">
          {node.children.map((child) => (
            <CategoryBranch
              key={child.id}
              node={child}
              selected={selected}
              onSelect={onSelect}
              depth={depth + 1}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function buttonClass(active: boolean): string {
  return active
    ? 'w-full rounded-md bg-stone-900 px-2 py-1 text-left text-white'
    : 'w-full rounded-md px-2 py-1 text-left text-stone-600 hover:bg-stone-100';
}

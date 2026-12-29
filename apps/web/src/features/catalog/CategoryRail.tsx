import type { Category } from '../../api/types';
import { Chip } from '../../ui/Chip';
import { categoryContains, findTopAncestor, shortCategoryName } from './categories';

interface CategoryRailProps {
  readonly nodes: readonly Category[];
  readonly selected?: string;
  readonly onSelect: (slug: string | undefined) => void;
}

/** Верхний уровень — чипами, подкатегории выбранного раздела — строкой ниже. */
export function CategoryRail({ nodes, selected, onSelect }: CategoryRailProps) {
  const top = selected ? findTopAncestor(nodes, selected) : undefined;
  const children = top?.children ?? [];

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <Chip active={!selected} onClick={() => onSelect(undefined)}>
          Всё
        </Chip>
        {nodes.map((node, index) => (
          <Chip
            key={node.id}
            active={top?.slug === node.slug}
            title={node.name}
            onClick={() => onSelect(node.slug)}
          >
            <span aria-hidden="true" className="mr-1.5 text-[10px] opacity-60">
              {String(index + 1).padStart(2, '0')}
            </span>
            {shortCategoryName(node)}
          </Chip>
        ))}
      </div>

      {top && children.length > 0 ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <button
            type="button"
            onClick={() => onSelect(top.slug)}
            className={subClass(selected === top.slug)}
          >
            Весь раздел
          </button>
          {children.map((child) => {
            const active = selected !== undefined && categoryContains(child, selected);
            return (
              <button
                key={child.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelect(child.slug)}
                className={subClass(active)}
              >
                {child.name}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function subClass(active: boolean): string {
  return active
    ? 'border-b border-ink pb-0.5 text-ink'
    : 'text-muted hover:text-ink';
}

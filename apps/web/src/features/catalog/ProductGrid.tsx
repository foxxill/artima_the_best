import { ProductTile, type ProductGridItem } from './ProductTile';

export type { ProductGridItem };

interface ProductGridProps {
  readonly items: readonly ProductGridItem[];
  /** Сетку можно переопределить: на главной «Новое» идёт в пять колонок. */
  readonly className?: string;
}

const DEFAULT_GRID = 'grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4';

export function ProductGrid({ items, className = DEFAULT_GRID }: ProductGridProps) {
  return (
    <ul className={className}>
      {items.map((item) => (
        <ProductTile key={item.id} item={item} />
      ))}
    </ul>
  );
}


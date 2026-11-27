import type { FormEvent } from 'react';
import type { ListingSort } from '../../api/types';

interface FilterBarProps {
  readonly minRub: string;
  readonly maxRub: string;
  readonly inStock: boolean;
  readonly sort: ListingSort;
  readonly activeCount: number;
  readonly onApply: (event: FormEvent<HTMLFormElement>) => void;
  readonly onSortChange: (sort: ListingSort) => void;
  readonly onReset: () => void;
}

/** Компактные фильтры: на мобиле и десктопе одинаково — раскрывающаяся строка. */
export function FilterBar({
  minRub,
  maxRub,
  inStock,
  sort,
  activeCount,
  onApply,
  onSortChange,
  onReset,
}: FilterBarProps) {
  return (
    <details
      key={`${minRub}|${maxRub}|${String(inStock)}`}
      className="border-y border-line"
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3 [&::-webkit-details-marker]:hidden">
        <span className="label-micro">
          Фильтры{activeCount > 0 ? ` · ${String(activeCount)}` : ''}
        </span>
        <span className="text-xs text-muted">Цена, наличие, сортировка</span>
      </summary>

      <form onSubmit={onApply} className="grid gap-4 pb-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-sm">
          <span className="label-micro">Цена от, ₽</span>
          <input
            name="minRub"
            defaultValue={minRub}
            inputMode="decimal"
            className="mt-1 w-full border-0 border-b border-line bg-transparent px-0 py-1 focus:border-ink focus:outline-none"
          />
        </label>
        <label className="block text-sm">
          <span className="label-micro">Цена до, ₽</span>
          <input
            name="maxRub"
            defaultValue={maxRub}
            inputMode="decimal"
            className="mt-1 w-full border-0 border-b border-line bg-transparent px-0 py-1 focus:border-ink focus:outline-none"
          />
        </label>
        <label className="flex items-end gap-2 pb-1.5 text-sm">
          <input type="checkbox" name="inStock" defaultChecked={inStock} className="accent-ink" />
          Только в наличии
        </label>
        <div className="flex items-end gap-3">
          <button
            type="submit"
            className="bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink/90"
          >
            Применить
          </button>
          <button
            type="button"
            onClick={onReset}
            className="text-sm text-muted underline underline-offset-4 hover:text-ink"
          >
            Сбросить
          </button>
        </div>
        <label className="block text-sm sm:col-span-2 lg:col-span-4">
          <span className="label-micro">Сортировка</span>
          <select
            value={sort}
            onChange={(event) => onSortChange(event.target.value as ListingSort)}
            className="mt-1 w-full border border-line bg-paper px-2 py-1.5 text-sm focus:border-ink focus:outline-none sm:w-56"
          >
            <option value="new">Свежее</option>
            <option value="price_asc">Сначала дешевле</option>
            <option value="price_desc">Сначала дороже</option>
          </select>
        </label>
      </form>
    </details>
  );
}

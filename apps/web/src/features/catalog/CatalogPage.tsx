import type { FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { parseRubles } from '../../lib/money';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { CategoryTree } from './CategoryTree';
import { ProductGrid } from './ProductGrid';
import { useCategories, useProductList } from './queries';

export function CatalogPage() {
  const [params, setParams] = useSearchParams();
  const categories = useCategories();

  const category = params.get('category') ?? undefined;
  const inStock = params.get('inStock') === 'true';
  const minPriceMinor = readMinor(params.get('minRub'));
  const maxPriceMinor = readMinor(params.get('maxRub'));

  const products = useProductList({ category, inStock, minPriceMinor, maxPriceMinor });
  const items = products.data?.pages.flatMap((page) => page.items) ?? [];

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = new URLSearchParams(params);

    const minRub = String(data.get('minRub') ?? '').trim();
    const maxRub = String(data.get('maxRub') ?? '').trim();
    setOrDelete(next, 'minRub', parseRubles(minRub) !== null ? minRub : '');
    setOrDelete(next, 'maxRub', parseRubles(maxRub) !== null ? maxRub : '');
    setOrDelete(next, 'inStock', data.get('inStock') === 'on' ? 'true' : '');
    setParams(next);
  }

  function selectCategory(slug: string | undefined) {
    const next = new URLSearchParams(params);
    setOrDelete(next, 'category', slug ?? '');
    setParams(next);
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[220px_1fr]">
      <aside className="space-y-6">
        <div>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-stone-500">
            Категории
          </h2>
          {categories.isPending ? <PageLoading /> : null}
          {categories.error ? <ErrorBox error={categories.error} /> : null}
          {categories.data ? (
            <CategoryTree
              nodes={categories.data}
              selected={category}
              onSelect={selectCategory}
            />
          ) : null}
        </div>

        <form onSubmit={applyFilters} className="space-y-3 text-sm">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Фильтры</h2>
          <label className="block">
            Цена от, ₽
            <input
              name="minRub"
              defaultValue={params.get('minRub') ?? ''}
              inputMode="decimal"
              className="mt-1 w-full rounded-md border border-stone-300 px-2 py-1"
            />
          </label>
          <label className="block">
            Цена до, ₽
            <input
              name="maxRub"
              defaultValue={params.get('maxRub') ?? ''}
              inputMode="decimal"
              className="mt-1 w-full rounded-md border border-stone-300 px-2 py-1"
            />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="inStock" defaultChecked={inStock} />
            Только в наличии
          </label>
          <button
            type="submit"
            className="w-full rounded-md bg-stone-900 px-3 py-2 text-white hover:bg-stone-700"
          >
            Применить
          </button>
        </form>
      </aside>

      <section className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Каталог handmade-товаров</h1>
          <p className="mt-1 text-sm text-stone-500">
            Цены — в рублях, оплата и корзина появятся на следующих этапах MVP.
          </p>
        </div>

        {products.isPending ? <PageLoading /> : null}
        {products.error ? <ErrorBox error={products.error} /> : null}
        {products.data && items.length === 0 ? (
          <EmptyState>По выбранным фильтрам товаров нет.</EmptyState>
        ) : null}
        {items.length > 0 ? <ProductGrid items={items} /> : null}

        {products.hasNextPage ? (
          <div className="text-center">
            <button
              type="button"
              disabled={products.isFetchingNextPage}
              onClick={() => void products.fetchNextPage()}
              className="rounded-md border border-stone-300 px-4 py-2 text-sm hover:bg-stone-100 disabled:opacity-50"
            >
              {products.isFetchingNextPage ? 'Загружаем…' : 'Показать ещё'}
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function readMinor(value: string | null): number | undefined {
  if (!value) return undefined;
  return parseRubles(value) ?? undefined;
}

function setOrDelete(params: URLSearchParams, key: string, value: string): void {
  if (value.length === 0) {
    params.delete(key);
  } else {
    params.set(key, value);
  }
}

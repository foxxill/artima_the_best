import type { FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import type { ListingSort } from '../../api/types';
import { parseRubles } from '../../lib/money';
import { EmptyState, ErrorBox, ProductGridLoading } from '../../ui/PageState';
import { RecommendationsBlock } from '../recommendations/RecommendationsBlock';
import { useSearchProducts } from '../search/queries';
import { CatalogHero } from './CatalogHero';
import { CategoryRail } from './CategoryRail';
import { CollectionChips } from './CollectionChips';
import { FilterBar } from './FilterBar';
import { ProductGrid } from './ProductGrid';
import { findCategory } from './categories';
import { useCategories, useProductList } from './queries';

export function CatalogPage() {
  const [params, setParams] = useSearchParams();
  const categories = useCategories();

  const q = (params.get('q') ?? '').trim();
  const searching = q.length > 0;
  const category = params.get('category') ?? undefined;
  const tags = parseTags(params.get('tags'));
  const sort = readSort(params.get('sort'));
  const inStock = params.get('inStock') === 'true';
  const minRub = params.get('minRub') ?? '';
  const maxRub = params.get('maxRub') ?? '';
  const minPriceMinor = readMinor(minRub);
  const maxPriceMinor = readMinor(maxRub);
  const hasPriceFilters = minPriceMinor !== undefined || maxPriceMinor !== undefined;
  const activeFilterCount = Number(hasPriceFilters) + Number(inStock) + Number(sort !== 'new');
  const heroVisible =
    !searching &&
    !category &&
    tags.length === 0 &&
    !inStock &&
    !hasPriceFilters &&
    sort === 'new';

  // Поиск и листинг не ходят в сеть одновременно: `q` переключает режим.
  const products = useProductList(
    { category, tags, sort, inStock, minPriceMinor, maxPriceMinor },
    !searching,
  );
  const search = useSearchProducts({ q, category, inStock, minPriceMinor, maxPriceMinor });

  const items = searching
    ? (search.data?.items ?? [])
    : (products.data?.pages.flatMap((page) => page.items) ?? []);
  const active = searching ? search : products;
  const selectedCategoryName = category
    ? (findCategory(categories.data ?? [], category)?.name ?? 'Раздел')
    : undefined;
  const Heading = heroVisible ? 'h2' : 'h1';

  function update(mutate: (next: URLSearchParams) => void) {
    const next = new URLSearchParams(params);
    mutate(next);
    setParams(next);
  }

  function selectCategory(slug: string | undefined) {
    update((next) => setOrDelete(next, 'category', slug ?? ''));
  }

  function toggleTag(tag: string) {
    const nextTags = tags.includes(tag)
      ? tags.filter((current) => current !== tag)
      : [...tags, tag];
    update((next) => setOrDelete(next, 'tags', nextTags.join(',')));
  }

  function changeSort(nextSort: ListingSort) {
    update((next) => setOrDelete(next, 'sort', nextSort === 'new' ? '' : nextSort));
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const nextMin = String(data.get('minRub') ?? '').trim();
    const nextMax = String(data.get('maxRub') ?? '').trim();

    update((next) => {
      setOrDelete(next, 'minRub', parseRubles(nextMin) !== null ? nextMin : '');
      setOrDelete(next, 'maxRub', parseRubles(nextMax) !== null ? nextMax : '');
      setOrDelete(next, 'inStock', data.get('inStock') === 'on' ? 'true' : '');
    });
  }

  function resetFilters() {
    update((next) => {
      next.delete('minRub');
      next.delete('maxRub');
      next.delete('inStock');
      next.delete('tags');
    });
  }

  function clearParam(key: string) {
    update((next) => next.delete(key));
  }

  return (
    <div className="space-y-10">
      {heroVisible ? <CatalogHero /> : null}

      <section className="space-y-5" aria-label="Разделы и фильтры">
        <CategoryRail
          nodes={categories.data ?? []}
          selected={category}
          onSelect={selectCategory}
        />
        {!searching ? <CollectionChips active={tags} onToggle={toggleTag} /> : null}
        <FilterBar
          minRub={minRub}
          maxRub={maxRub}
          inStock={inStock}
          sort={sort}
          activeCount={activeFilterCount}
          onApply={applyFilters}
          onSortChange={changeSort}
          onReset={resetFilters}
        />
        {categories.error ? <ErrorBox error={categories.error} /> : null}
      </section>

      {searching && search.data?.degraded ? (
        <div
          role="status"
          className="border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          AI-поиск недоступен — показываем результаты по словам.
        </div>
      ) : null}

      <section id="catalog" className="scroll-mt-28 space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
          <div>
            <Heading className="font-display font-display text-2xl font-semibold tracking-tight">
              {searching ? `Результаты: «${q}»` : (selectedCategoryName ?? 'Свежее')}
            </Heading>
            <p className="mt-1 text-sm text-muted">
              {searching
                ? 'Поиск по смыслу — фильтры уточняют выдачу.'
                : 'Отобрано вручную: то, что цепляет.'}
            </p>
          </div>
          <span className="text-xs tabular-nums text-muted">
            {items.length > 0 ? `Показано ${String(items.length)}` : ''}
          </span>
        </header>

        {activeFilterCount > 0 || tags.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="label-micro mr-1">Выбрано</span>
            {minRub ? (
              <ActiveChip label={`от ${minRub} ₽`} onRemove={() => clearParam('minRub')} />
            ) : null}
            {maxRub ? (
              <ActiveChip label={`до ${maxRub} ₽`} onRemove={() => clearParam('maxRub')} />
            ) : null}
            {inStock ? (
              <ActiveChip label="в наличии" onRemove={() => clearParam('inStock')} />
            ) : null}
            {tags.map((tag) => (
              <ActiveChip key={tag} label={`#${tag}`} onRemove={() => toggleTag(tag)} />
            ))}
          </div>
        ) : null}

        {active.isPending ? <ProductGridLoading /> : null}
        {active.error ? <ErrorBox error={active.error} /> : null}
        {active.data && items.length === 0 ? (
          <EmptyState>
            {searching
              ? `По запросу «${q}» ничего не нашлось. Попробуйте короче — или загляните в новое.`
              : 'Здесь пока тихо. Загляните в другие разделы — или в новое.'}
          </EmptyState>
        ) : null}
        {items.length > 0 ? <ProductGrid items={items} /> : null}

        {!searching && products.hasNextPage ? (
          <div className="pt-2 text-center">
            <button
              type="button"
              disabled={products.isFetchingNextPage}
              onClick={() => void products.fetchNextPage()}
              className="w-full border border-ink px-4 py-3 text-sm font-medium hover:bg-ink hover:text-paper disabled:opacity-50 sm:w-auto sm:min-w-64"
            >
              {products.isFetchingNextPage ? 'Загружаем…' : 'Показать ещё ↓'}
            </button>
          </div>
        ) : null}
      </section>

      {!searching ? (
        <div className="border-t border-line pt-8">
          <RecommendationsBlock />
        </div>
      ) : null}
    </div>
  );
}

function ActiveChip({ label, onRemove }: { readonly label: string; readonly onRemove: () => void }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      className="inline-flex items-center gap-1 border border-ink px-2 py-1 text-xs hover:bg-ink hover:text-paper"
    >
      {label}
      <span aria-hidden="true">×</span>
      <span className="sr-only">Убрать фильтр</span>
    </button>
  );
}

function readMinor(value: string): number | undefined {
  if (!value) return undefined;
  return parseRubles(value) ?? undefined;
}

function readSort(raw: string | null): ListingSort {
  return raw === 'price_asc' || raw === 'price_desc' ? raw : 'new';
}

function parseTags(raw: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((tag) => tag.trim().toLowerCase())
    .filter((tag) => tag.length > 0);
}

function setOrDelete(params: URLSearchParams, key: string, value: string): void {
  if (value.length === 0) {
    params.delete(key);
  } else {
    params.set(key, value);
  }
}

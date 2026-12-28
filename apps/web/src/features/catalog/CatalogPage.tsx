import type { FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type { ListingSort } from '../../api/types';
import { categoryPath } from '../../app/paths';
import { parseRubles } from '../../lib/money';
import { EmptyState, ProductGridLoading } from '../../ui/PageState';
import { RecommendationsBlock } from '../recommendations/RecommendationsBlock';
import { SystemErrorPage } from '../system/SystemErrorPage';
import { CategoryRail } from './CategoryRail';
import { CollectionChips } from './CollectionChips';
import { FilterBar } from './FilterBar';
import { ProductGrid } from './ProductGrid';
import { useCategories, useProductList } from './queries';

export interface CatalogPageProps {
  /** Категория из адреса `/c/{category}[/{sub}]`: уходит в запрос как `category`. */
  readonly category?: string;
  /** Постоянная метка страницы `/tag/{tag}`: добавляется к выбранным чипами. */
  readonly tag?: string;
  /** Заголовок раздела: имя категории, «Новинки» или `#метка`. */
  readonly title: string;
  readonly subtitle?: string;
  /** На странице метки чипы скрываются: метка уже в заголовке. */
  readonly showTagChips?: boolean;
}

const DEFAULT_SUBTITLE = 'Отобрано вручную: то, что цепляет.';

/**
 * Листинг витрины (`PUB-04`, этап 4.1): раздел задаёт адрес (`/c/…`, `/tag/…`, `/new`),
 * фильтры, сортировка и метки-чипы живут в query-параметрах — ссылка воспроизводима.
 * Полная панель фильтров, фасеты и счётчик — этап 4.2.
 */
export function CatalogPage({
  category,
  tag,
  title,
  subtitle = DEFAULT_SUBTITLE,
  showTagChips = true,
}: CatalogPageProps) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const categories = useCategories();

  const sort = readSort(params.get('sort'));
  const inStock = params.get('inStock') === 'true';
  const minRub = params.get('minRub') ?? '';
  const maxRub = params.get('maxRub') ?? '';
  const minPriceMinor = readMinor(minRub);
  const maxPriceMinor = readMinor(maxRub);
  const hasPriceFilters = minPriceMinor !== undefined || maxPriceMinor !== undefined;
  const chipTags = parseTags(params.get('tags'));
  const tags = tag ? uniqueTags([tag, ...chipTags]) : chipTags;
  const activeFilterCount = Number(hasPriceFilters) + Number(inStock) + Number(sort !== 'new');

  const products = useProductList({
    category,
    tags,
    sort,
    inStock,
    minPriceMinor,
    maxPriceMinor,
  });
  const items = products.data?.pages.flatMap((page) => page.items) ?? [];

  function update(mutate: (next: URLSearchParams) => void) {
    const next = new URLSearchParams(params);
    mutate(next);
    setParams(next);
  }

  function selectCategory(slug: string | undefined) {
    // Раздел — часть адреса (`CAT-01`): рейл уводит на его страницу, а не в query.
    void navigate(slug ? categoryPath(slug) : '/new');
  }

  function toggleTag(nextTag: string) {
    const nextTags = chipTags.includes(nextTag)
      ? chipTags.filter((current) => current !== nextTag)
      : [...chipTags, nextTag];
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
      <section className="space-y-5" aria-label="Разделы и фильтры">
        <CategoryRail
          nodes={categories.data ?? []}
          selected={category}
          onSelect={selectCategory}
        />
        {showTagChips ? <CollectionChips active={chipTags} onToggle={toggleTag} /> : null}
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
        {categories.error ? <SystemErrorPage error={categories.error} /> : null}
      </section>

      <section id="catalog" className="scroll-mt-28 space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold uppercase tracking-[-0.03em]">
              {title}
            </h1>
            <p className="mt-1 text-sm text-muted">{subtitle}</p>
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
            {chipTags.map((nextTag) => (
              <ActiveChip key={nextTag} label={`#${nextTag}`} onRemove={() => toggleTag(nextTag)} />
            ))}
          </div>
        ) : null}

        {products.isPending ? <ProductGridLoading /> : null}
        {products.error ? (
          <SystemErrorPage error={products.error} onRetry={() => void products.refetch()} />
        ) : null}
        {products.data && items.length === 0 ? (
          <EmptyState>Здесь пока тихо. Загляните в другие разделы — или в новое.</EmptyState>
        ) : null}
        {items.length > 0 ? <ProductGrid items={items} /> : null}

        {products.hasNextPage ? (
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

      <div className="border-t border-line pt-8">
        <RecommendationsBlock />
      </div>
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

/** Метка страницы `/tag/{tag}` не дублируется, если её же выбрали чипом. */
function uniqueTags(tags: readonly string[]): string[] {
  return [...new Set(tags)];
}

function setOrDelete(params: URLSearchParams, key: string, value: string): void {
  if (value.length === 0) {
    params.delete(key);
  } else {
    params.set(key, value);
  }
}

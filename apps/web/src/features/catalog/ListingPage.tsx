import { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import type { AvailabilityMode, ListingSort } from '../../api/types';
import { categoryPath } from '../../app/paths';
import { parseRubles } from '../../lib/money';
import { EmptyState, ProductGridLoading } from '../../ui/PageState';
import { Seo } from '../../ui/Seo';
import { RecommendationsBlock } from '../recommendations/RecommendationsBlock';
import { SystemErrorPage } from '../system/SystemErrorPage';
import { CategoryRail } from './CategoryRail';
import { CollectionChips } from './CollectionChips';
import { ListingFilters, type ListingFilterValues } from './ListingFilters';
import { ProductGrid } from './ProductGrid';
import {
  AVAILABILITY_LABELS,
  SORT_LABELS,
  SORT_OPTIONS,
  leadDaysLabel,
  parseAttributes,
  parseAvailability,
  parseTags,
  productsCountLabel,
  readSort,
} from './listing-filters';
import { useCategories, useListing, useNewProducts } from './queries';

export interface ListingPageProps {
  /** Корень раздела из адреса `/c/{category}[/{sub}]`: уходит в запрос как `category`. */
  readonly category?: string;
  /** Подкатегория из адреса `/c/{category}/{sub}`: уходит в запрос как `sub`. */
  readonly sub?: string;
  /** Постоянная метка страницы `/tag/{tag}`: добавляется к выбранным чипами. */
  readonly tag?: string;
  /** Заголовок раздела: имя категории, «Новинки» или `#метка`. */
  readonly title: string;
  readonly subtitle?: string;
  /** На странице метки чипы скрываются: метка уже в заголовке. */
  readonly showTagChips?: boolean;
  /** «Новинки» (`PUB-13`, этап 4.5): выдача `/api/new` — товары за 30 дней. */
  readonly newOnly?: boolean;
  /** SEO-заголовок раздела из админки (`SYSF-06`, этап 4.7); `null` — берётся `title`. */
  readonly seoTitle?: string | null;
  /** SEO-описание раздела из админки; `null` — берётся `subtitle`. */
  readonly seoDescription?: string | null;
  /** Страница низкоценная по определению (например, `/tag/{tag}`): `noindex`. */
  readonly noindex?: boolean;
}

const DEFAULT_SUBTITLE = 'Отобрано вручную: то, что цепляет.';

/**
 * Листинг витрины (`PUB-04`, `CAT-01…CAT-06`, этап 4.2): раздел задаёт адрес
 * (`/c/…`, `/tag/…`, `/new`), а фильтры, сортировка и метки живут в query-параметрах —
 * любая комбинация воспроизводится по ссылке. Панель фильтров, чипы, счётчик «N товаров»
 * и фасеты приходят одним запросом `GET /api/listings`; подгрузка следующих страниц
 * идёт курсором и адрес не меняет.
 */
export function ListingPage({
  category,
  sub,
  tag,
  title,
  subtitle = DEFAULT_SUBTITLE,
  showTagChips = true,
  newOnly = false,
  seoTitle = null,
  seoDescription = null,
  noindex = false,
}: ListingPageProps) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const categories = useCategories();

  const sort = readSort(params.get('sort'));
  const minRub = params.get('minRub') ?? '';
  const maxRub = params.get('maxRub') ?? '';
  const minPriceMinor = readMinor(minRub);
  const maxPriceMinor = readMinor(maxRub);
  const availability = parseAvailability(params.get('availability'));
  const brand = params.get('brand') ?? '';
  const city = params.get('city') ?? '';
  const maxLeadDays = readLeadDays(params.get('maxLeadDays'));
  const attributes = parseAttributes(params);
  const inStock = params.get('inStock') === 'true';
  const chipTags = parseTags(params.get('tags'));
  const tags = tag ? uniqueTags([tag, ...chipTags]) : chipTags;

  const filterValues: ListingFilterValues = {
    minRub,
    maxRub,
    availability,
    brand,
    city,
    maxLeadDays,
    attributes,
  };
  const attributeCount = Object.values(attributes).reduce(
    (sum, values) => sum + values.length,
    0,
  );
  const activeFilterCount =
    Number(minPriceMinor !== undefined) +
    Number(maxPriceMinor !== undefined) +
    availability.length +
    Number(brand.length > 0) +
    Number(city.length > 0) +
    Number(maxLeadDays !== undefined) +
    attributeCount +
    Number(inStock) +
    Number(sort !== 'recommended');

  const listingFilters = {
    ...(category ? { category } : {}),
    ...(sub ? { sub } : {}),
    ...(tags.length > 0 ? { tags } : {}),
    ...(Object.keys(attributes).length > 0 ? { attributes } : {}),
    ...(brand ? { brand } : {}),
    ...(city ? { city } : {}),
    ...(availability.length > 0 ? { availability } : {}),
    ...(maxLeadDays !== undefined ? { maxLeadDays } : {}),
    sort,
    ...(minPriceMinor !== undefined ? { minPriceMinor } : {}),
    ...(maxPriceMinor !== undefined ? { maxPriceMinor } : {}),
    ...(inStock ? { inStock: true } : {}),
  };
  // «Новинки» (`PUB-13`, этап 4.5) — тот же листинг с окном публикации 30 дней.
  const listing = useListing(listingFilters, !newOnly);
  const fresh = useNewProducts(listingFilters, newOnly);
  const products = newOnly ? fresh : listing;

  const items = products.data?.pages.flatMap((page) => page.items) ?? [];
  const total = products.data?.pages[0]?.total ?? 0;
  const facets = products.data?.pages[0]?.facets;

  // Возврат назад сохраняет позицию (`CAT-01`): запоминаем прокрутку по адресу
  // с фильтрами и восстанавливаем её, когда первая страница снова загружена.
  const scrollKey = `listing-scroll:${location.pathname}${location.search}`;
  const restored = useRef(false);
  useEffect(() => {
    restored.current = false;
  }, [scrollKey]);
  useEffect(() => {
    if (restored.current || !products.data) {
      return;
    }
    restored.current = true;
    const saved = readScroll(scrollKey);
    if (saved > 0) {
      try {
        window.scrollTo({ top: saved });
      } catch {
        // jsdom и приватный режим: прокрутка не критична для листинга.
      }
    }
  }, [products.data, scrollKey]);
  useEffect(
    () => () => {
      writeScroll(scrollKey, window.scrollY);
    },
    [scrollKey],
  );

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
    update((next) => setOrDelete(next, 'sort', nextSort === 'recommended' ? '' : nextSort));
  }

  function applyFilters(values: ListingFilterValues) {
    update((next) => {
      setOrDelete(next, 'minRub', values.minRub);
      setOrDelete(next, 'maxRub', values.maxRub);
      setOrDelete(next, 'availability', values.availability.join(','));
      setOrDelete(next, 'brand', values.brand);
      setOrDelete(next, 'city', values.city);
      setOrDelete(
        next,
        'maxLeadDays',
        values.maxLeadDays === undefined ? '' : String(values.maxLeadDays),
      );
      for (const key of [...next.keys()]) {
        if (key.startsWith('attr[')) {
          next.delete(key);
        }
      }
      for (const [code, selected] of Object.entries(values.attributes)) {
        for (const value of selected) {
          next.append(`attr[${code}]`, value);
        }
      }
    });
  }

  function resetFilters() {
    update((next) => {
      for (const key of [
        'minRub',
        'maxRub',
        'availability',
        'brand',
        'city',
        'maxLeadDays',
        'inStock',
        'tags',
      ]) {
        next.delete(key);
      }
      for (const key of [...next.keys()]) {
        if (key.startsWith('attr[')) {
          next.delete(key);
        }
      }
    });
  }

  function clearParam(key: string) {
    update((next) => next.delete(key));
  }

  function toggleAvailability(mode: AvailabilityMode) {
    const next = availability.includes(mode)
      ? availability.filter((item) => item !== mode)
      : [...availability, mode];
    update((nextParams) => setOrDelete(nextParams, 'availability', next.join(',')));
  }

  function toggleAttribute(code: string, value: string) {
    const current = attributes[code] ?? [];
    const next = current.includes(value)
      ? current.filter((item) => item !== value)
      : [...current, value];
    update((nextParams) => {
      nextParams.delete(`attr[${code}]`);
      for (const item of next) {
        nextParams.append(`attr[${code}]`, item);
      }
    });
  }

  const brandName = facets?.brands.find((item) => item.slug === brand)?.name ?? brand;
  const attributeOptionName = (code: string, value: string): string =>
    facets?.attributes
      .find((item) => item.code === code)
      ?.options.find((option) => option.slug === value)?.name ?? value;

  // `CAT-06`: при нуле результатов подсказываем, какой фильтр ослабить.
  const suggestions: { label: string; onRemove: () => void }[] = [
    ...(minPriceMinor !== undefined
      ? [{ label: `цена от ${minRub} ₽`, onRemove: () => clearParam('minRub') }]
      : []),
    ...(maxPriceMinor !== undefined
      ? [{ label: `цена до ${maxRub} ₽`, onRemove: () => clearParam('maxRub') }]
      : []),
    ...availability.map((mode) => ({
      label: AVAILABILITY_LABELS[mode].toLowerCase(),
      onRemove: () => toggleAvailability(mode),
    })),
    ...(brand ? [{ label: `бренд «${brandName}»`, onRemove: () => clearParam('brand') }] : []),
    ...(city ? [{ label: `город ${city}`, onRemove: () => clearParam('city') }] : []),
    ...(maxLeadDays !== undefined
      ? [{ label: leadDaysLabel(maxLeadDays), onRemove: () => clearParam('maxLeadDays') }]
      : []),
    ...Object.entries(attributes).flatMap(([code, values]) =>
      values.map((value) => ({
        label: attributeOptionName(code, value),
        onRemove: () => toggleAttribute(code, value),
      })),
    ),
    ...(inStock ? [{ label: 'только в наличии', onRemove: () => clearParam('inStock') }] : []),
  ];


  // `SYSF-06` (этап 4.7): canonical — адрес раздела без фильтров; комбинации фильтров,
  // сортировки и меток закрыты `noindex`, чтобы низкоценные дубли не попадали в индекс.
  const filtered = activeFilterCount > 0 || chipTags.length > 0;

  return (
    <div className="space-y-10">
      <Seo
        title={seoTitle ?? title}
        description={seoDescription ?? subtitle}
        canonicalPath={location.pathname}
        noindex={noindex || filtered}
      />
      <section className="space-y-5" aria-label="Разделы и фильтры">
        <CategoryRail
          nodes={categories.data ?? []}
          selected={sub ?? category}
          onSelect={selectCategory}
        />
        {showTagChips ? <CollectionChips active={chipTags} onToggle={toggleTag} /> : null}
        <ListingFilters
          facets={facets}
          value={filterValues}
          activeCount={activeFilterCount}
          onApply={applyFilters}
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
          <div className="flex flex-col items-end gap-1">
            <label className="flex items-center gap-2 text-xs text-muted">
              <span className="label-micro">Сортировка</span>
              <select
                value={sort}
                onChange={(event) => changeSort(event.target.value as ListingSort)}
                className="border border-line bg-paper px-2 py-1 text-sm text-ink focus:border-ink focus:outline-none"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {SORT_LABELS[option]}
                  </option>
                ))}
              </select>
            </label>
            <p aria-live="polite" className="text-xs tabular-nums text-muted">
              {products.data ? productsCountLabel(total) : ''}
            </p>
          </div>
        </header>

        {sort === 'recommended' ? (
          <details className="text-xs text-muted">
            <summary className="cursor-pointer">Как формируется «Рекомендуем»</summary>
            <p className="mt-1 max-w-prose">
              Сначала товары с продажами, затем свежие публикации. Метки редакции и оплата
              на позицию не влияют — <Link to="/how-we-curate">как мы отбираем</Link>.
            </p>
          </details>
        ) : null}

        {activeFilterCount > 0 || tags.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="label-micro mr-1">Выбрано</span>
            {minRub ? (
              <ActiveChip label={`от ${minRub} ₽`} onRemove={() => clearParam('minRub')} />
            ) : null}
            {maxRub ? (
              <ActiveChip label={`до ${maxRub} ₽`} onRemove={() => clearParam('maxRub')} />
            ) : null}
            {availability.map((mode) => (
              <ActiveChip
                key={mode}
                label={AVAILABILITY_LABELS[mode]}
                onRemove={() => toggleAvailability(mode)}
              />
            ))}
            {brand ? (
              <ActiveChip label={brandName} onRemove={() => clearParam('brand')} />
            ) : null}
            {city ? <ActiveChip label={city} onRemove={() => clearParam('city')} /> : null}
            {maxLeadDays !== undefined ? (
              <ActiveChip
                label={leadDaysLabel(maxLeadDays)}
                onRemove={() => clearParam('maxLeadDays')}
              />
            ) : null}
            {Object.entries(attributes).flatMap(([code, values]) =>
              values.map((value) => (
                <ActiveChip
                  key={`${code}:${value}`}
                  label={attributeOptionName(code, value)}
                  onRemove={() => toggleAttribute(code, value)}
                />
              )),
            )}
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
          <EmptyState>
            <p>Ничего не нашлось.</p>
            {suggestions.length > 0 ? (
              <div className="mt-3 space-y-2">
                <p className="text-sm">Попробуйте ослабить фильтры:</p>
                <div className="flex flex-wrap justify-center gap-2">
                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion.label}
                      type="button"
                      onClick={suggestion.onRemove}
                      className="border border-ink px-2 py-1 text-xs text-ink hover:bg-ink hover:text-paper"
                    >
                      Убрать «{suggestion.label}»
                    </button>
                  ))}
                </div>
                <p className="text-sm">
                  Или <Link to="/ai">спросите ARTIMA AI</Link> — подберём похожее.
                </p>
              </div>
            ) : (
              <p className="mt-2 text-sm">
                Загляните в другие разделы — или в <Link to="/new">новинки</Link>.
              </p>
            )}
          </EmptyState>
        ) : null}
        {items.length > 0 ? (
          <>
            {/* Плитки — `<h3>`, поэтому разделу нужен свой `<h2>` для порядка заголовков. */}
            <h2 className="sr-only">Товары раздела</h2>
            <ProductGrid items={items} />
          </>
        ) : null}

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
  if (!value) {
    return undefined;
  }
  return parseRubles(value) ?? undefined;
}

function readLeadDays(raw: string | null): number | undefined {
  if (!raw) {
    return undefined;
  }
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 ? value : undefined;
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

function readScroll(key: string): number {
  try {
    const raw = sessionStorage.getItem(key);
    const value = raw === null ? 0 : Number(raw);
    return Number.isFinite(value) ? value : 0;
  } catch {
    return 0;
  }
}

function writeScroll(key: string, value: number): void {
  try {
    sessionStorage.setItem(key, String(value));
  } catch {
    // Приватный режим: сохранение позиции не критично.
  }
}


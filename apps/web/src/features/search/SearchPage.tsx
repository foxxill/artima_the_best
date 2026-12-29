import { Link, useNavigate, useSearchParams } from 'react-router';
import type { SearchChip, SearchSections } from '../../api/search-types';
import { brandPath, categoriesPath, collectionPath, searchPath } from '../../app/paths';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { EmptyState, ProductGridLoading } from '../../ui/PageState';
import { Seo } from '../../ui/Seo';
import { ProductGrid } from '../catalog/ProductGrid';
import { SystemErrorPage } from '../system/SystemErrorPage';
import { useSearchProducts } from './queries';
import { SearchFeedback } from './SearchFeedback';
import { VisualSearchPanel } from './VisualSearchPanel';
import { VisualSearchResults } from './VisualSearchResults';

/** Коды снятых чипов из адреса: `?skip=price,color` (этап 5.1). */
function parseSkip(value: string | null): string[] {
  if (!value) {
    return [];
  }
  return [
    ...new Set(
      value
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item.length > 0),
    ),
  ];
}

/**
 * Выдача поиска (`PUB-05`, этап 5.1): `/search?q=`. AI показывает распознанные чипы
 * (категория, материал, цвет, цена) — их можно снять одним касанием; рядом с товарами
 * идут секции «Бренды» и «Подборки и материалы» (`AI-F21`).
 * Визуальный поиск (`AI-F05`, этап 5.2) живёт на том же адресе: `/search?image={refId}`.
 */
export function SearchPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const q = (params.get('q') ?? '').trim();
  const imageRef = (params.get('image') ?? '').trim();
  const skip = parseSkip(params.get('skip'));
  const search = useSearchProducts({ q, inStock: false, skip });
  const items = search.data?.items ?? [];
  const chips = search.data?.meta.chips ?? [];
  const sections = search.data?.sections;

  function removeChip(code: string) {
    const next = [...new Set([...skip, code])];
    const nextParams = new URLSearchParams(params);
    nextParams.set('skip', next.join(','));
    void navigate(`/search?${nextParams.toString()}`);
  }

  return (
    <div className="space-y-6">
      {/* Выдача поиска — низкоценная страница: `noindex` без canonical (`SYSF-06`, этап 4.7). */}
      <Seo
        title={q.length > 0 ? `Поиск: «${q}»` : 'Поиск по витрине'}
        description="Поиск по витрине ARTIMA: смысловой поиск по описаниям, материалам и образам."
        noindex
      />
      <Breadcrumbs items={[{ label: 'Главная', to: '/' }, { label: 'Поиск' }]} />

      {imageRef.length > 0 ? (
        <VisualSearchResults refId={imageRef} />
      ) : q.length === 0 ? (
        <section className="space-y-4">
          <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">
            Поиск по витрине
          </h1>
          <p className="max-w-2xl text-sm text-muted">
            Введите запрос в строке поиска сверху — например, «синяя керамическая ваза до 100».
            Ищем по смыслу описаний, понимаем опечатки и транслит. Можно искать и по фото.
          </p>
          <VisualSearchPanel />
          <p className="text-sm">
            <Link to={categoriesPath()}>Все категории →</Link>
          </p>
        </section>
      ) : (
        <section className="space-y-5">
          <header className="border-b border-line pb-3">
            <h1 className="font-display text-2xl font-extrabold uppercase tracking-[-0.03em]">
              Результаты: «{q}»
            </h1>
            <p className="mt-1 text-sm text-muted">
              Поиск по смыслу: подходящие товары — по описанию, материалам и образам.
            </p>
          </header>

          {chips.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-[0.14em] text-muted">
                AI понял так:
              </span>
              {chips.map((chip) => (
                <ChipPill key={chip.code} chip={chip} onRemove={() => removeChip(chip.code)} />
              ))}
            </div>
          ) : null}

          {search.data?.degraded ? (
            <div
              role="status"
              className="border border-status-pending-border bg-status-pending-bg px-4 py-3 text-sm text-status-pending-text"
            >
              AI-поиск недоступен — показываем результаты по словам.
            </div>
          ) : null}

          {search.isPending ? <ProductGridLoading /> : null}
          {search.error ? (
            <SystemErrorPage error={search.error} onRetry={() => void search.refetch()} />
          ) : null}
          {search.data && items.length === 0 ? (
            <EmptyState>
              По запросу «{q}» ничего не нашлось.
              {chips.length > 0 ? (
                <span className="mt-3 flex flex-wrap items-center justify-center gap-2">
                  <span className="text-sm text-muted">Попробуйте убрать фильтр:</span>
                  {chips.map((chip) => (
                    <button
                      key={chip.code}
                      type="button"
                      onClick={() => removeChip(chip.code)}
                      className="rounded-full border border-line px-3 py-1 text-xs font-bold text-ink hover:border-ink"
                    >
                      {chipLabel(chip)}
                    </button>
                  ))}
                </span>
              ) : (
                ' Попробуйте короче — или загляните в новое.'
              )}
            </EmptyState>
          ) : null}
          {items.length > 0 ? (
            <>
              {/* Плитки — `<h3>`, поэтому выдаче нужен свой `<h2>` для порядка заголовков. */}
              <h2 className="sr-only">Найденные товары</h2>
              <ProductGrid items={items} />
              {/* Обратная связь по выдаче (`AI-F10`, этап 5.3). */}
              <SearchFeedback query={q} queryId={search.data?.queryId ?? null} />
            </>
          ) : null}

          {sections ? <SearchSectionsBlock sections={sections} /> : null}
        </section>
      )}
    </div>
  );
}

function chipLabel(chip: SearchChip): string {
  return `${chip.name}: ${chip.values.map((value) => value.value).join(', ')}`;
}

function ChipPill({ chip, onRemove }: { readonly chip: SearchChip; readonly onRemove: () => void }) {
  const label = chipLabel(chip);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1 text-xs font-bold text-ink">
      {label}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Убрать фильтр ${label}`}
        className="text-muted hover:text-ink"
      >
        ×
      </button>
    </span>
  );
}

function SearchSectionsBlock({ sections }: { readonly sections: SearchSections }) {
  const hasBrands = sections.brands.length > 0;
  const hasCollections = sections.collections.length > 0;
  const hasMaterials = sections.materials.length > 0;
  if (!hasBrands && !hasCollections && !hasMaterials) {
    return null;
  }

  const linkClass =
    'rounded-full border border-line bg-white px-3 py-1 text-sm font-bold text-ink no-underline hover:border-ink';

  return (
    <div className="space-y-6 border-t border-line pt-6">
      {hasBrands ? (
        <section aria-labelledby="search-brands">
          <h2 id="search-brands" className="font-display text-lg font-extrabold">
            Бренды
          </h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {sections.brands.map((brand) => (
              <li key={brand.slug}>
                <Link to={brandPath(brand.slug)} className={linkClass}>
                  {brand.name}
                  {brand.verified ? ' · проверен' : ''}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {hasCollections || hasMaterials ? (
        <section aria-labelledby="search-collections">
          <h2 id="search-collections" className="font-display text-lg font-extrabold">
            Подборки и материалы
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {sections.collections.map((collection) => (
              <Link key={collection.slug} to={collectionPath(collection.slug)} className={linkClass}>
                {collection.title}
              </Link>
            ))}
            {sections.materials.map((material) => (
              <Link
                key={`${material.code}:${material.slug}`}
                to={searchPath(material.value)}
                className={linkClass}
              >
                {material.value} · {material.productCount}
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
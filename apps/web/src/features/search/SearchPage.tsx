import { Link, useSearchParams } from 'react-router';
import { categoriesPath } from '../../app/paths';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { EmptyState, ProductGridLoading } from '../../ui/PageState';
import { Seo } from '../../ui/Seo';
import { ProductGrid } from '../catalog/ProductGrid';
import { SystemErrorPage } from '../system/SystemErrorPage';
import { useSearchProducts } from './queries';

/**
 * Выдача поиска (`PUB-05`, этап 4.1): `/search?q=`. Поиск по смыслу уже работает,
 * распознанные чипы и загрузка фото-референса (`AI-01`/`AI-03`) — этап 5.1.
 */
export function SearchPage() {
  const [params] = useSearchParams();
  const q = (params.get('q') ?? '').trim();
  const search = useSearchProducts({ q, inStock: false });
  const items = search.data?.items ?? [];

  return (
    <div className="space-y-6">
      {/* Выдача поиска — низкоценная страница: `noindex` без canonical (`SYSF-06`, этап 4.7). */}
      <Seo
        title={q.length > 0 ? `Поиск: «${q}»` : 'Поиск по витрине'}
        description="Поиск по витрине ARTIMA: смысловой поиск по описаниям, материалам и образам."
        noindex
      />
      <Breadcrumbs items={[{ label: 'Главная', to: '/' }, { label: 'Поиск' }]} />

      {q.length === 0 ? (
        <section className="space-y-4">
          <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">
            Поиск по витрине
          </h1>
          <p className="max-w-2xl text-sm text-muted">
            Введите запрос в строке поиска сверху — например, «льняное платье свободного кроя,
            землистые оттенки». Ищем по смыслу описаний; поиск по фото появится позже.
          </p>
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
              По запросу «{q}» ничего не нашлось. Попробуйте короче — или загляните в новое.
            </EmptyState>
          ) : null}
          {items.length > 0 ? (
            <>
              {/* Плитки — `<h3>`, поэтому выдаче нужен свой `<h2>` для порядка заголовков. */}
              <h2 className="sr-only">Найденные товары</h2>
              <ProductGrid items={items} />
            </>
          ) : null}
        </section>
      )}
    </div>
  );
}
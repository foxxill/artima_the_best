import { useState } from 'react';
import { useNavigate } from 'react-router';
import { deleteImageSearch } from '../../api/search';
import { EmptyState, ProductGridLoading } from '../../ui/PageState';
import { ProductGrid } from '../catalog/ProductGrid';
import { SystemErrorPage } from '../system/SystemErrorPage';
import { useImageSearch } from './queries';

/**
 * Выдача визуального поиска (`AI-F05`, `AI-03`, этап 5.2): признаки кадра
 * показываются чипами с пометкой «предположительно», товары — сеткой.
 * «Удалить фото» убирает референс вместе с файлом и вектором (`§6.4`).
 */
export function VisualSearchResults({ refId }: { readonly refId: string }) {
  const navigate = useNavigate();
  const query = useImageSearch(refId);
  const [deleting, setDeleting] = useState(false);

  async function remove() {
    setDeleting(true);
    try {
      await deleteImageSearch(refId);
      void navigate('/search');
    } finally {
      setDeleting(false);
    }
  }

  const data = query.data;
  const items = data?.items ?? [];

  return (
    <section className="space-y-5">
      <header className="border-b border-line pb-3">
        <h1 className="font-display text-2xl font-extrabold uppercase tracking-[-0.03em]">
          Поиск по фото
        </h1>
        <p className="mt-1 text-sm text-muted">
          Похожие товары по цвету, тону и форме кадра. Признаки определены по пикселям —
          это предположение, а не характеристика товара.
        </p>
      </header>

      {data && data.features.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-[0.14em] text-muted">
            AI предположил:
          </span>
          {data.features.map((feature) => (
            <span
              key={feature.code}
              className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1 text-xs font-bold text-ink"
            >
              {feature.name}: {feature.value}
              <span className="font-normal text-muted">· предположительно</span>
            </span>
          ))}
        </div>
      ) : null}

      {data?.degraded ? (
        <div
          role="status"
          className="border border-status-pending-border bg-status-pending-bg px-4 py-3 text-sm text-status-pending-text"
        >
          AI-поиск недоступен — показываем результаты по словам.
        </div>
      ) : null}

      {query.isPending ? <ProductGridLoading /> : null}
      {query.error ? (
        <SystemErrorPage error={query.error} onRetry={() => void query.refetch()} />
      ) : null}
      {data && items.length === 0 ? (
        <EmptyState>Похожих товаров не нашлось. Попробуйте другое фото.</EmptyState>
      ) : null}
      {items.length > 0 ? (
        <>
          {/* Плитки — `<h3>`, поэтому выдаче нужен свой `<h2>` для порядка заголовков. */}
          <h2 className="sr-only">Найденные товары</h2>
          <ProductGrid items={items} />
        </>
      ) : null}

      <div className="border-t border-line pt-4">
        <button
          type="button"
          onClick={() => void remove()}
          disabled={deleting}
          className="rounded-full border border-line px-4 py-2 text-sm font-bold text-ink hover:border-ink disabled:opacity-60"
        >
          {deleting ? 'Удаляем…' : 'Удалить фото'}
        </button>
      </div>
    </section>
  );
}

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { listCollections } from '../../api/collections';
import { Badge } from '../../ui/Badge';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';

/** Редакционные подборки ARTIMA SELECTS: только опубликованные, порядок задаёт редакция. */
export function SelectsPage() {
  const collections = useQuery({ queryKey: ['collections'], queryFn: listCollections });

  if (collections.isPending) {
    return <PageLoading />;
  }
  if (collections.error) {
    return <ErrorBox error={collections.error} />;
  }

  return (
    <section className="space-y-6">
      <div>
        <p className="label-micro">ARTIMA SELECTS</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
          Подборки редакции
        </h1>
      </div>

      {collections.data.length === 0 ? (
        <EmptyState>Подборок пока нет.</EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {collections.data.map((collection) => (
            <li key={collection.slug}>
              <Link
                to={`/selects/${collection.slug}`}
                className="flex h-full flex-col rounded-card border border-line bg-paper p-6 no-underline hover:border-ink/40"
              >
                {collection.isSponsored ? <Badge tone="outline">Партнёрский материал</Badge> : null}
                <h2 className="mt-2 font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
                  {collection.title}
                </h2>
                {collection.description ? (
                  <p className="mt-2 text-sm text-muted">{collection.description}</p>
                ) : null}
                <p className="mt-auto pt-4 text-xs text-muted">
                  Товаров: {collection.itemCount}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
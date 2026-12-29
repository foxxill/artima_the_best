import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { listCollections } from '../../api/collections';
import { collectionPath } from '../../app/paths';
import { Badge } from '../../ui/Badge';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { Seo } from '../../ui/Seo';
import { useCategories } from '../catalog/queries';

/**
 * ARTIMA SELECTS (`PUB-15`, этап 4.5): обложки подборок, фильтр по категории.
 * Порядок задаёт редакция; черновики публике не видны.
 */
export function SelectsPage() {
  const [params, setParams] = useSearchParams();
  const category = params.get('category') ?? '';
  const categories = useCategories();
  const collections = useQuery({
    queryKey: ['collections', category],
    queryFn: () => listCollections(category || undefined),
  });

  function selectCategory(slug: string): void {
    const next = new URLSearchParams(params);
    if (slug.length === 0) {
      next.delete('category');
    } else {
      next.set('category', slug);
    }
    setParams(next);
  }

  if (collections.isPending) {
    return <PageLoading />;
  }
  if (collections.error) {
    return <ErrorBox error={collections.error} />;
  }

  return (
    <section className="space-y-6">
      {/* Фильтр по категории — низкоценный дубль: `noindex` (`SYSF-06`, этап 4.7). */}
      <Seo
        title="Подборки редакции"
        description="ARTIMA SELECTS — тематические подборки редакции: лимитированные серии, ручная работа, кастом. Метки не продаются."
        canonicalPath="/selects"
        noindex={category !== ''}
      />
      <div>
        <p className="label-micro">ARTIMA SELECTS</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
          Подборки редакции
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Тематический выбор редакции: метки «Выбор редакции» не продаются и не влияют на
          позицию в каталоге — <Link to="/how-we-curate">как мы отбираем</Link>.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Категории">
        <button
          type="button"
          onClick={() => selectCategory('')}
          aria-pressed={category === ''}
          className={`border px-3 py-1 text-xs ${
            category === ''
              ? 'border-ink bg-ink text-paper'
              : 'border-line text-ink hover:border-ink'
          }`}
        >
          Все категории
        </button>
        {(categories.data ?? []).map((node) => (
          <button
            key={node.slug}
            type="button"
            onClick={() => selectCategory(node.slug)}
            aria-pressed={category === node.slug}
            className={`border px-3 py-1 text-xs ${
              category === node.slug
                ? 'border-ink bg-ink text-paper'
                : 'border-line text-ink hover:border-ink'
            }`}
          >
            {node.name}
          </button>
        ))}
      </div>

      {collections.data.length === 0 ? (
        <EmptyState>
          {category ? 'В этом разделе подборок пока нет.' : 'Подборок пока нет.'}
        </EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {collections.data.map((collection) => (
            <li key={collection.slug}>
              <Link
                to={collectionPath(collection.slug)}
                className="flex h-full flex-col overflow-hidden rounded-card border border-line bg-paper no-underline hover:border-ink/40"
              >
                <div className="aspect-[4/3] w-full bg-card">
                  {collection.coverUrl ? (
                    <img
                      src={collection.coverUrl}
                      alt=""
                      width={800}
                      height={600}
                      className="h-full w-full object-cover"
                      loading="lazy"
                      decoding="async"
                    />
                  ) : null}
                </div>
                <div className="flex flex-1 flex-col p-5">
                  {collection.isSponsored ? (
                    <Badge tone="outline">Партнёрский материал</Badge>
                  ) : null}
                  <h2 className="mt-2 font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
                    {collection.title}
                  </h2>
                  {collection.description ? (
                    <p className="mt-2 text-sm text-muted">{collection.description}</p>
                  ) : null}
                  <p className="mt-auto pt-4 text-xs text-muted">
                    Товаров: {collection.itemCount}
                    {collection.curatorName ? ` · куратор ${collection.curatorName}` : ''}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
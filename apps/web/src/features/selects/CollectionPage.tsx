import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { getCollection } from '../../api/collections';
import { Badge } from '../../ui/Badge';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { ProductGrid } from '../catalog/ProductGrid';

/** Карточка подборки: описание редакции и товары в заданном порядке. */
export function CollectionPage() {
  const { slug = '' } = useParams();
  const collection = useQuery({
    queryKey: ['collection', slug],
    queryFn: () => getCollection(slug),
    enabled: slug !== '',
    retry: false,
  });

  if (collection.isPending) {
    return <PageLoading />;
  }
  if (collection.error) {
    if (
      collection.error instanceof ApiError &&
      collection.error.code === 'COLLECTION_NOT_FOUND'
    ) {
      return <EmptyState>Подборка не найдена.</EmptyState>;
    }
    return <ErrorBox error={collection.error} />;
  }

  const data = collection.data;
  return (
    <section className="space-y-6">
      <div>
        <p className="label-micro">ARTIMA SELECTS</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
          {data.title}
        </h1>
        {data.isSponsored ? (
          <p className="mt-2">
            <Badge tone="outline">Партнёрский материал</Badge>
          </p>
        ) : null}
        {data.description ? (
          <p className="mt-3 max-w-2xl text-sm text-muted">{data.description}</p>
        ) : null}
      </div>

      {data.items.length === 0 ? (
        <EmptyState>В подборке пока нет товаров.</EmptyState>
      ) : (
        <ProductGrid items={data.items} />
      )}
    </section>
  );
}
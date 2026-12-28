import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { getCollection } from '../../api/collections';
import { brandPath } from '../../app/paths';
import { Badge } from '../../ui/Badge';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { ProductGrid } from '../catalog/ProductGrid';

/**
 * Подборка ARTIMA SELECTS (`PUB-16`, этап 4.5): заголовок, автор-куратор, дата,
 * интро, товары в заданном порядке, связанные бренды и метка партнёрства.
 */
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
  const brands = relatedBrands(data.items);
  return (
    <section className="space-y-6">
      <div>
        <p className="label-micro">ARTIMA SELECTS</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
          {data.title}
        </h1>
        <p className="mt-2 text-xs text-muted">
          {data.curatorName ? `Куратор: ${data.curatorName}` : 'Выбор редакции ARTIMA'}
          {data.publishedAt
            ? ` · ${new Date(data.publishedAt).toLocaleDateString('ru-RU')}`
            : ''}
        </p>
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

      {brands.length > 0 ? (
        <section aria-label="Бренды подборки" className="border-t border-line pt-6">
          <h2 className="label-micro">Бренды подборки</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {brands.map((brand) => (
              <li key={brand.slug}>
                <Link
                  to={brandPath(brand.slug)}
                  className="inline-flex border border-line px-3 py-1 text-xs text-ink no-underline hover:border-ink"
                >
                  {brand.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </section>
  );
}

/** Связанные бренды подборки: уникальные мастерские из состава, в порядке появления. */
function relatedBrands(
  items: readonly { readonly shopSlug: string; readonly shopName: string }[],
): { slug: string; name: string }[] {
  const seen = new Map<string, string>();
  for (const item of items) {
    if (!seen.has(item.shopSlug)) {
      seen.set(item.shopSlug, item.shopName);
    }
  }
  return [...seen.entries()].map(([slug, name]) => ({ slug, name }));
}
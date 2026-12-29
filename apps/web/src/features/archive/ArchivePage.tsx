import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { getArchiveCard } from '../../api/catalog';
import { ApiError } from '../../api/client';
import { archivePath, brandPath, categoriesPath } from '../../app/paths';
import { formatMinor } from '../../lib/money';
import { Badge } from '../../ui/Badge';
import { EmptyState, ErrorBox, PageLoading, ProductGridLoading } from '../../ui/PageState';
import { Seo } from '../../ui/Seo';
import { ProductGrid } from '../catalog/ProductGrid';
import { FollowButton } from '../community/FollowButton';
import { useSimilarProducts } from '../search/queries';
import { parseArchiveId } from './archiveId';

/**
 * Архивная страница (`PUB-30`, этап 2.5): проданный единственный экземпляр или товар,
 * снятый с продажи. Показывает фото, бренд, «Продано» и похожие товары.
 */
export function ArchivePage() {
  const { slugAndId = '' } = useParams<{ slugAndId: string }>();
  const productId = parseArchiveId(slugAndId);
  // `key` сбрасывает активное фото при переходе на другую архивную страницу.
  return <ArchiveView key={slugAndId} productId={productId} />;
}

function ArchiveView({ productId }: { readonly productId: string | null }) {
  const card = useQuery({
    queryKey: ['archive', productId],
    queryFn: () => getArchiveCard(productId ?? ''),
    enabled: productId !== null,
    retry: false,
  });
  const similar = useSimilarProducts(productId ?? '');
  const [activeImage, setActiveImage] = useState(0);

  if (productId === null) {
    return <ArchiveMissing />;
  }
  if (card.isPending) {
    return <PageLoading />;
  }
  if (card.error) {
    if (card.error instanceof ApiError && card.error.status === 404) {
      return <ArchiveMissing />;
    }
    return <ErrorBox error={card.error} />;
  }

  const product = card.data;
  if (!product) {
    return null;
  }
  const mainImage = product.imageUrls[activeImage] ?? product.imageUrls[0];

  return (
    <div className="space-y-8">
      {/* Архивная страница — `noindex`: товар снят с витрины (`SYSF-06`, этап 4.7). */}
      <Seo
        title={product.title}
        description={product.description}
        image={mainImage ?? null}
        canonicalPath={archivePath(product.slug, product.id)}
        noindex
      />
      <nav className="text-sm text-muted">
        <Link to={categoriesPath()} className="no-underline hover:underline">
          Все категории
        </Link>
        <span className="px-2">/</span>
        <span className="text-ink">Архив</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-2">
        <div className="overflow-hidden rounded-card border border-line bg-paper">
          <div className="aspect-square bg-line/40">
            {mainImage ? (
              <img
                src={mainImage}
                alt={product.title}
                width={1000}
                height={1000}
                decoding="async"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-ink/70">
                Без фото
              </div>
            )}
          </div>
          {product.imageUrls.length > 1 ? (
            <ul className="flex flex-wrap gap-2 p-3">
              {product.imageUrls.map((url, index) => (
                <li key={`${url}-${index}`}>
                  <button
                    type="button"
                    aria-label={`Фото ${index + 1}`}
                    aria-pressed={activeImage === index}
                    onClick={() => setActiveImage(index)}
                    className={`h-16 w-16 overflow-hidden rounded-card bg-line/40 ${
                      activeImage === index
                        ? 'ring-2 ring-ink ring-offset-2 ring-offset-paper'
                        : ''
                    }`}
                  >
                    <img
                      src={url}
                      alt=""
                      width={160}
                      height={160}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="space-y-6">
          <div className="space-y-2">
            <Badge tone={product.sold ? 'signal' : 'outline'}>
              {product.sold ? 'Продано' : 'Больше не продаётся'}
            </Badge>
            <h1 className="font-display text-3xl font-extrabold leading-tight tracking-[-0.03em]">
              {product.title}
            </h1>
            <p className="font-display text-3xl font-extrabold tabular-nums">
              {formatMinor(product.priceFromMinor)}
            </p>
            <p className="text-sm text-muted">Категория: {product.category.name}</p>
          </div>

          {product.shop ? (
            <section className="space-y-2 rounded-card border border-line bg-paper p-4">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Бренд</h2>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Link
                  to={brandPath(product.shop.slug)}
                  className="text-lg font-medium no-underline"
                >
                  {product.shop.name}
                </Link>
                <FollowButton shopId={product.shop.id} />
              </div>
            </section>
          ) : null}

          <section className="space-y-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Описание</h2>
            <p className="whitespace-pre-line text-sm leading-6 text-ink">
              {product.description}
            </p>
            {product.materials.length > 0 ? (
              <p className="text-sm text-muted">Материалы: {product.materials.join(', ')}</p>
            ) : null}
          </section>
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Похожие товары
        </h2>
        {similar.isPending ? <ProductGridLoading count={6} /> : null}
        {similar.error ? <ErrorBox error={similar.error} /> : null}
        {similar.data && similar.data.items.length === 0 ? (
          <EmptyState>Похожих товаров пока нет.</EmptyState>
        ) : null}
        {similar.data && similar.data.items.length > 0 ? (
          <ProductGrid items={similar.data.items} />
        ) : null}
      </section>
    </div>
  );
}

function ArchiveMissing() {
  return (
    <div className="mx-auto max-w-md space-y-4 py-10 text-center">
      <h1 className="font-display text-3xl font-semibold tracking-tight">Архив</h1>
      <EmptyState>Архивная страница не найдена — возможно, товар ещё продаётся.</EmptyState>
      <p>
        <Link to={categoriesPath()}>← Все категории</Link>
      </p>
    </div>
  );
}


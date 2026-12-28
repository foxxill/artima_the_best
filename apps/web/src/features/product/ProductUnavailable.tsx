import { Link } from 'react-router';
import { ApiError } from '../../api/client';
import { brandPath, categoriesPath } from '../../app/paths';
import type { ProductGoneDetails } from '../../api/types';
import { EmptyState, ErrorBox, ProductGridLoading } from '../../ui/PageState';
import { ProductGrid } from '../catalog/ProductGrid';
import { useSimilarProducts } from '../search/queries';

/**
 * Разбор `details` ошибки `410 PRODUCT_GONE` (этап 2.5): сервер может не прислать
 * их целиком, поэтому каждое поле проверяется отдельно.
 */
export function parseGoneDetails(details: unknown): ProductGoneDetails | null {
  if (typeof details !== 'object' || details === null) {
    return null;
  }
  const source = details as Record<string, unknown>;
  if (typeof source.productId !== 'string') {
    return null;
  }
  const shop = source.shop;
  return {
    productId: source.productId,
    reason: source.reason === 'ARCHIVED' ? 'ARCHIVED' : 'UNAVAILABLE',
    ...(typeof source.archiveUrl === 'string' ? { archiveUrl: source.archiveUrl } : {}),
    ...(isShopRef(shop) ? { shop } : {}),
  };
}

function isShopRef(value: unknown): value is { readonly slug: string; readonly name: string } {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const source = value as Record<string, unknown>;
  return typeof source.slug === 'string' && typeof source.name === 'string';
}

/**
 * Состояние `SYS-02` (этап 2.5): товар больше не продаётся. Причина — в общих словах,
 * ниже похожие товары, ссылка на архивную страницу (если она есть) и бренд.
 */
export function ProductUnavailable({ error }: { readonly error: ApiError }) {
  const details = parseGoneDetails(error.details);
  const similar = useSimilarProducts(details?.productId ?? '');

  return (
    <div className="space-y-8">
      <div className="mx-auto max-w-xl space-y-3 py-6 text-center">
        <p className="label-micro">Товар недоступен</p>
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">
          Товар больше не продаётся
        </h1>
        <p className="text-sm text-muted">
          Возможно, экземпляр продан или товар снят с продажи. Похожие работы — ниже.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 text-sm">
          {details?.archiveUrl ? (
            <Link to={details.archiveUrl}>Архивная страница товара →</Link>
          ) : null}
          {details?.shop ? (
            <Link to={brandPath(details.shop.slug)}>Бренд: {details.shop.name} →</Link>
          ) : null}
          <Link to={categoriesPath()}>Все категории →</Link>
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
          Похожие товары
        </h2>
        {similar.isPending && details ? <ProductGridLoading count={6} /> : null}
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

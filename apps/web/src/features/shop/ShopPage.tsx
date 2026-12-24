import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { getShop } from '../../api/shops';
import { formatMinor } from '../../lib/money';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { ProductGrid } from '../catalog/ProductGrid';
import { useProductList } from '../catalog/queries';

export function ShopPage() {
  const { shopSlug = '' } = useParams<{ shopSlug: string }>();

  const shop = useQuery({
    queryKey: ['shop', shopSlug],
    queryFn: () => getShop(shopSlug),
    enabled: shopSlug !== '',
    retry: false,
  });
  const products = useProductList({ shop: shopSlug, inStock: false }, shopSlug !== '');
  const items = products.data?.pages.flatMap((page) => page.items) ?? [];

  if (shop.isPending) {
    return <PageLoading />;
  }
  if (shop.error) {
    return <ErrorBox error={shop.error} />;
  }
  if (!shop.data) {
    return null;
  }

  const data = shop.data;

  return (
    <div className="space-y-8">
      <header className="flex flex-col gap-4 rounded-card border border-line bg-paper p-6 sm:flex-row sm:items-center">
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-full bg-line/40">
          {data.logoUrl ? (
            <img src={data.logoUrl} alt={data.name} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-muted">
              лого
            </div>
          )}
        </div>
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight">{data.name}</h1>
          <p className="text-sm text-muted">
            {data.city ?? 'Город не указан'} · {data.pickupAvailable ? 'самовывоз' : 'без самовывоза'}{' '}
            · доставка{' '}
            {data.shippingPriceMinor === 0 ? 'бесплатно' : formatMinor(data.shippingPriceMinor)}
          </p>
          {data.description ? (
            <p className="max-w-2xl text-sm leading-6 text-ink">{data.description}</p>
          ) : null}
        </div>
      </header>

      {data.returnPolicy ? (
        <section className="rounded-card border border-line bg-paper p-5">
          <h2 className="label-micro">Условия возврата</h2>
          <p className="mt-2 max-w-3xl whitespace-pre-line text-sm leading-6 text-ink">
            {data.returnPolicy}
          </p>
        </section>
      ) : null}

      <section className="space-y-6">
        <h2 className="font-display text-xl font-semibold tracking-tight">Товары мастерской</h2>

        {products.isPending ? <PageLoading /> : null}
        {products.error ? <ErrorBox error={products.error} /> : null}
        {products.data && items.length === 0 ? (
          <EmptyState>Мастерская ещё не опубликовала товары.</EmptyState>
        ) : null}
        {items.length > 0 ? <ProductGrid items={items} /> : null}

        {products.hasNextPage ? (
          <div className="text-center">
            <button
              type="button"
              disabled={products.isFetchingNextPage}
              onClick={() => void products.fetchNextPage()}
              className="rounded-card border border-line px-4 py-2 text-sm hover:bg-line/30 disabled:opacity-50"
            >
              {products.isFetchingNextPage ? 'Загружаем…' : 'Показать ещё'}
            </button>
          </div>
        ) : null}
      </section>
    </div>
  );
}

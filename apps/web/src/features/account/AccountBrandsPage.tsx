import { Link } from 'react-router';
import { brandPath } from '../../app/paths';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { ProductGrid } from '../catalog/ProductGrid';
import { FollowButton } from '../community/FollowButton';
import { useFollows } from '../community/queries';

/** Любимые бренды покупателя (этап 8 «Демо v1»): бренды и их новинки одной лентой. */
export function AccountBrandsPage() {
  const follows = useFollows();

  if (follows.isPending) {
    return <PageLoading />;
  }
  if (follows.error) {
    return <ErrorBox error={follows.error} />;
  }

  const shops = follows.data?.shops ?? [];
  const newProducts = follows.data?.newProducts ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label-micro">Покупки</p>
          <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">
            Любимые бренды
          </h1>
          <p className="mt-1 text-sm text-muted">
            Бренды, за которыми вы следите, и их свежие работы.
          </p>
        </div>
        <Link to="/brands" className="text-sm">
          Все бренды →
        </Link>
      </div>

      {shops.length === 0 ? (
        <EmptyState>
          Вы пока не подписались ни на один бренд. <Link to="/brands">Выбрать бренд →</Link>
        </EmptyState>
      ) : (
        <>
          <section className="space-y-4">
            <h2 className="font-display text-xl font-semibold tracking-tight">Бренды</h2>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {shops.map((shop) => (
                <li
                  key={shop.id}
                  className="flex items-center gap-3 rounded-card border border-line bg-paper p-4"
                >
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-line/40">
                    {shop.logoUrl ? (
                      <img src={shop.logoUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[10px] text-muted">
                        лого
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link
                      to={brandPath(shop.slug)}
                      className="block truncate font-medium no-underline hover:underline"
                    >
                      {shop.name}
                    </Link>
                    <p className="text-xs text-muted">{shop.city ?? 'Город не указан'}</p>
                  </div>
                  <FollowButton shopId={shop.id} />
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-4">
            <h2 className="font-display text-xl font-semibold tracking-tight">Новинки брендов</h2>
            {newProducts.length === 0 ? (
              <EmptyState>Бренды пока не опубликовали новые товары.</EmptyState>
            ) : (
              <ProductGrid items={newProducts} />
            )}
          </section>
        </>
      )}
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { listShops } from '../../api/shops';
import { brandPath } from '../../app/paths';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';

/** Каталог брендов: только активные и не скрытые, по имени. */
export function BrandsPage() {
  const shops = useQuery({ queryKey: ['brands'], queryFn: listShops });

  if (shops.isPending) {
    return <PageLoading />;
  }
  if (shops.error) {
    return <ErrorBox error={shops.error} />;
  }

  return (
    <section className="space-y-6">
      <div>
        <p className="label-micro">Бренды</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
          Бренды ARTIMA
        </h1>
      </div>

      {shops.data.length === 0 ? (
        <EmptyState>Пока нет брендов.</EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shops.data.map((shop) => (
            <li key={shop.id}>
              <Link
                to={brandPath(shop.slug)}
                className="block overflow-hidden rounded-card border border-line bg-paper no-underline hover:border-ink/40"
              >
                <div className="h-32 w-full bg-line/30">
                  {shop.coverUrl ? (
                    <img
                      src={shop.coverUrl}
                      alt=""
                      width={1200}
                      height={400}
                      className="h-full w-full object-cover"
                      loading="lazy"
                      decoding="async"
                    />
                  ) : null}
                </div>
                <div className="flex items-center gap-3 p-4">
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-line/40">
                    {shop.logoUrl ? (
                      <img
                        src={shop.logoUrl}
                        alt={shop.name}
                        width={96}
                        height={96}
                        className="h-full w-full object-cover"
                        loading="lazy"
                        decoding="async"
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium text-ink">{shop.name}</p>
                    <p className="text-sm text-muted">
                      {shop.specialization ?? shop.city ?? 'Бренд ARTIMA'}
                    </p>
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

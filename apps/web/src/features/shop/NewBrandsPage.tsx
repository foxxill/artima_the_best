import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { listNewBrands } from '../../api/brands';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { Seo } from '../../ui/Seo';
import { BrandDirectoryCard } from './BrandDirectoryCard';

/**
 * «Новые бренды» (`PUB-14`, `CAT-14`, этап 4.5): бренды, допущенные за последние
 * 90 дней, с мини-витринами работ. Свежие — первыми.
 */
export function NewBrandsPage() {
  const brands = useQuery({ queryKey: ['new-brands'], queryFn: listNewBrands });

  if (brands.isPending) {
    return <PageLoading />;
  }
  if (brands.error) {
    return <ErrorBox error={brands.error} />;
  }

  return (
    <section className="space-y-6">
      <Seo
        title="Новые бренды ARTIMA"
        description="Мастерские, которые прошли допуск ARTIMA за последние 90 дней: Brand Space, история, процесс и работы бренда."
        canonicalPath="/new-brands"
      />
      <div>
        <p className="label-micro">Новые бренды</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
          Новые бренды ARTIMA
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Мастерские, которые прошли допуск за последние 90 дней. Загляните в Brand Space —
          там история, процесс и работы бренда.
        </p>
      </div>

      {brands.data.items.length === 0 ? (
        <EmptyState>
          Новых брендов пока нет. <Link to="/brands">Все бренды →</Link>
        </EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {brands.data.items.map((item) => (
            <BrandDirectoryCard key={item.shop.id} item={item} />
          ))}
        </ul>
      )}
    </section>
  );
}

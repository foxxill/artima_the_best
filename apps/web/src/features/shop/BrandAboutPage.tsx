import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { getBrandAbout } from '../../api/brands';
import { brandPath, brandTermsPath } from '../../app/paths';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { EmptyState, PageLoading } from '../../ui/PageState';
import { SystemPage } from '../../ui/SystemPage';
import { SystemErrorPage } from '../system/SystemErrorPage';
import { BrandBlocks } from './BrandBlocks';
import { SuspendedShop, shopNameFromDetails } from './SuspendedShop';

/**
 * «О бренде и процессе» (`PUB-10`, этап 4.4): `/b/{brand}/about`. История,
 * процесс, команда, мастерская, материалы, лукбук и внешние ссылки (`BRD-07`).
 */
export function BrandAboutPage() {
  const { brand = '' } = useParams<{ brand: string }>();

  const about = useQuery({
    queryKey: ['brand-about', brand],
    queryFn: () => getBrandAbout(brand),
    enabled: brand !== '',
    retry: false,
  });

  if (about.isPending) {
    return <PageLoading />;
  }
  if (about.error) {
    if (about.error instanceof ApiError && about.error.code === 'SHOP_SUSPENDED') {
      return <SuspendedShop shopName={shopNameFromDetails(about.error.details)} />;
    }
    if (about.error instanceof ApiError && about.error.code === 'SHOP_NOT_FOUND') {
      return (
        <SystemPage code="404" title="Бренд не найден">
          <Link to="/brands">Все бренды →</Link>
        </SystemPage>
      );
    }
    return <SystemErrorPage error={about.error} />;
  }
  if (!about.data) {
    return null;
  }

  const { shop, blocks, brand: brandInfo } = about.data;

  return (
    <div className="space-y-8">
      <Breadcrumbs
        items={[
          { label: 'Бренды', to: '/brands' },
          { label: shop.name, to: brandPath(shop.slug) },
          { label: 'О бренде' },
        ]}
      />

      <header className="space-y-2">
        <p className="label-micro">О бренде и процессе</p>
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">{shop.name}</h1>
        {brandInfo.verified ? (
          <p className="max-w-2xl text-sm text-ink">
            <span className="font-medium">Бренд проверен ARTIMA</span>
            <span className="text-muted">
              {' '}
              — проверены идентичность, авторство по портфолио и способность исполнять заказы.
            </span>
          </p>
        ) : null}
      </header>

      {blocks.length === 0 ? (
        <EmptyState>Бренд ещё не рассказал о себе — загляните в его товары.</EmptyState>
      ) : (
        <BrandBlocks blocks={blocks} />
      )}

      <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <Link to={brandPath(shop.slug)} className="text-ink underline underline-offset-4">
          ← К товарам бренда
        </Link>
        <Link to={brandTermsPath(shop.slug)} className="text-ink underline underline-offset-4">
          Условия бренда →
        </Link>
      </p>
    </div>
  );
}

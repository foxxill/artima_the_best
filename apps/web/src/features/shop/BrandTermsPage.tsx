import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { getBrandTerms } from '../../api/brands';
import { brandPath } from '../../app/paths';
import { formatMinor } from '../../lib/money';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { PageLoading } from '../../ui/PageState';
import { SystemPage } from '../../ui/SystemPage';
import { SystemErrorPage } from '../system/SystemErrorPage';
import { formatSeller } from '../product/product-format';
import { SuspendedShop, shopNameFromDetails } from './SuspendedShop';

/**
 * Условия бренда (`PUB-11`, `BRD-06`, этап 4.4): `/b/{brand}/terms`. Доставка,
 * самовывоз, возврат, производство и юридические данные продавца (`BRD-12`).
 */
export function BrandTermsPage() {
  const { brand = '' } = useParams<{ brand: string }>();

  const terms = useQuery({
    queryKey: ['brand-terms', brand],
    queryFn: () => getBrandTerms(brand),
    enabled: brand !== '',
    retry: false,
  });

  if (terms.isPending) {
    return <PageLoading />;
  }
  if (terms.error) {
    if (terms.error instanceof ApiError && terms.error.code === 'SHOP_SUSPENDED') {
      return <SuspendedShop shopName={shopNameFromDetails(terms.error.details)} />;
    }
    if (terms.error instanceof ApiError && terms.error.code === 'SHOP_NOT_FOUND') {
      return (
        <SystemPage code="404" title="Бренд не найден">
          <Link to="/brands">Все бренды →</Link>
        </SystemPage>
      );
    }
    return <SystemErrorPage error={terms.error} />;
  }
  if (!terms.data) {
    return null;
  }

  const { shop, brand: brandInfo, terms: data } = terms.data;

  return (
    <div className="space-y-8">
      <Breadcrumbs
        items={[
          { label: 'Бренды', to: '/brands' },
          { label: shop.name, to: brandPath(shop.slug) },
          { label: 'Условия' },
        ]}
      />

      <header className="space-y-2">
        <p className="label-micro">Условия бренда</p>
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">{shop.name}</h1>
        <p className="text-sm text-muted">
          {shop.city ?? 'Город не указан'} ·{' '}
          {data.pickupAvailable ? 'самовывоз доступен' : 'без самовывоза'}
        </p>
      </header>

      <section className="rounded-card border border-line bg-paper p-5">
        <h2 className="label-micro">Доставка</h2>
        <p className="mt-2 text-sm text-ink">
          Стоимость доставки:{' '}
          {data.shippingPriceMinor === 0 ? 'бесплатно' : formatMinor(data.shippingPriceMinor)}
        </p>
        <p className="mt-1 text-sm text-muted">
          {data.pickupAvailable
            ? 'Можно забрать самовывозом — бренд согласует адрес после оплаты.'
            : 'Самовывоз бренд не предлагает.'}
        </p>
      </section>

      <section className="rounded-card border border-line bg-paper p-5">
        <h2 className="label-micro">Возврат</h2>
        {data.returnPolicy ? (
          <p className="mt-2 max-w-3xl whitespace-pre-line text-sm leading-6 text-ink">
            {data.returnPolicy}
          </p>
        ) : (
          <p className="mt-2 text-sm text-muted">Бренд не заполнил условия возврата.</p>
        )}
      </section>

      <section className="rounded-card border border-line bg-paper p-5">
        <h2 className="label-micro">Производство и сроки</h2>
        {data.productionTerms ? (
          <p className="mt-2 max-w-3xl whitespace-pre-line text-sm leading-6 text-ink">
            {data.productionTerms}
          </p>
        ) : null}
        {data.productionInfo ? (
          <p className="mt-2 max-w-3xl whitespace-pre-line text-sm leading-6 text-muted">
            {data.productionInfo}
          </p>
        ) : null}
        {!data.productionTerms && !data.productionInfo ? (
          <p className="mt-2 text-sm text-muted">Бренд не заполнил условия производства.</p>
        ) : null}
      </section>

      <section className="rounded-card border border-line bg-paper p-5">
        <h2 className="label-micro">Продавец</h2>
        {data.legal ? (
          <p className="mt-2 text-sm text-ink">Продавец: {formatSeller(data.legal)}</p>
        ) : (
          <p className="mt-2 text-sm text-muted">Юридические данные продавца не заполнены.</p>
        )}
        {brandInfo.verified ? (
          <p className="mt-2 max-w-2xl text-sm text-ink">
            <span className="font-medium">Бренд проверен ARTIMA</span>
            <span className="text-muted">
              {' '}
              — проверены идентичность, авторство по портфолио и способность исполнять заказы.
              Это не гарантия качества каждого изделия.
            </span>
          </p>
        ) : null}
      </section>

      <p className="text-sm">
        <Link to={brandPath(shop.slug)} className="text-ink underline underline-offset-4">
          ← К товарам бренда
        </Link>
      </p>
    </div>
  );
}
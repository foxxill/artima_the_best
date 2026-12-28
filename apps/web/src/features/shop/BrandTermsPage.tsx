import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { getShop } from '../../api/shops';
import { brandPath } from '../../app/paths';
import { formatMinor } from '../../lib/money';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { PageLoading } from '../../ui/PageState';
import { SystemPage } from '../../ui/SystemPage';
import { SystemErrorPage } from '../system/SystemErrorPage';
import { SuspendedShop, shopNameFromDetails } from './SuspendedShop';

/**
 * Условия бренда (`PUB-11`, этап 4.1): `/b/{brand}/terms`. Показывает то, что
 * бренд уже заполнил в профиле: доставку, самовывоз, возврат и производство.
 * Блоки Brand Space и юридические данные продавца приходят с этапом 4.4.
 */
export function BrandTermsPage() {
  const { brand = '' } = useParams<{ brand: string }>();

  const shop = useQuery({
    queryKey: ['shop', brand],
    queryFn: () => getShop(brand),
    enabled: brand !== '',
    retry: false,
  });

  if (shop.isPending) {
    return <PageLoading />;
  }
  if (shop.error) {
    if (shop.error instanceof ApiError && shop.error.code === 'SHOP_SUSPENDED') {
      return <SuspendedShop shopName={shopNameFromDetails(shop.error.details)} />;
    }
    if (shop.error instanceof ApiError && shop.error.code === 'SHOP_NOT_FOUND') {
      return (
        <SystemPage code="404" title="Бренд не найден">
          <Link to="/brands">Все бренды →</Link>
        </SystemPage>
      );
    }
    return <SystemErrorPage error={shop.error} />;
  }

  const data = shop.data;
  if (!data) {
    return null;
  }

  return (
    <div className="space-y-8">
      <Breadcrumbs
        items={[
          { label: 'Бренды', to: '/brands' },
          { label: data.name, to: brandPath(data.slug) },
          { label: 'Условия' },
        ]}
      />

      <header className="space-y-2">
        <p className="label-micro">Условия бренда</p>
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">{data.name}</h1>
        <p className="text-sm text-muted">
          {data.city ?? 'Город не указан'} ·{' '}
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

      <p className="text-sm">
        <Link to={brandPath(data.slug)} className="text-ink underline underline-offset-4">
          ← К товарам бренда
        </Link>
      </p>
    </div>
  );
}
import { useState } from 'react';
import { Link } from 'react-router';
import { formatMinor } from '../../lib/money';
import { Button, buttonClass } from '../../ui/Button';
import { ErrorBox, PageLoading, SectionTitle } from '../../ui/PageState';
import { useSellerOrders } from '../orders/queries';
import { ProductForm } from './ProductForm';
import { SellerNav } from './SellerNav';
import { SellerProducts } from './SellerProducts';
import { ShopCreateForm } from './ShopCreateForm';
import { ShopSettingsForm } from './ShopSettingsForm';
import { SHOP_STATUS_LABEL } from './labels';
import { useMyShop, useSellerProducts } from './queries';

export function SellerPage() {
  const shop = useMyShop();
  const hasShop = Boolean(shop.data);
  const products = useSellerProducts(hasShop);
  const orders = useSellerOrders(hasShop);
  const [settingsOpen, setSettingsOpen] = useState(false);

  if (shop.isPending) {
    return <PageLoading />;
  }
  if (shop.error) {
    return <ErrorBox error={shop.error} />;
  }
  if (!shop.data) {
    return (
      <div className="space-y-6">
        <SellerNav showOrders={false} />
        <ShopCreateForm />
      </div>
    );
  }

  const data = shop.data;
  const productList = products.data ?? [];
  const storefrontCount = productList.filter(
    (product) => product.status === 'PUBLISHED' && !product.isHidden,
  ).length;
  const draftCount = productList.filter((product) => product.status === 'DRAFT').length;
  const toShipCount = (orders.data ?? []).filter((order) => order.status === 'PAID').length;
  const storefrontVisible = data.status === 'ACTIVE' && !data.isHidden;

  return (
    <div className="space-y-8">
      <SellerNav shopSlug={storefrontVisible ? data.slug : null} />

      <header className="space-y-4 rounded-card border border-line bg-paper p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <p className="label-micro">Мастерская</p>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">
                {data.name}
              </h1>
              <span className="rounded-full border border-line px-2.5 py-0.5 text-xs font-medium">
                {SHOP_STATUS_LABEL[data.status]}
              </span>
              {data.isHidden ? (
                <span className="rounded-full border border-signal/30 bg-signal/10 px-2.5 py-0.5 text-xs font-medium text-signal">
                  скрыта с витрины
                </span>
              ) : null}
            </div>
            <p className="text-sm text-muted">
              {data.city ?? 'Город не указан'} · доставка{' '}
              {data.shippingPriceMinor === 0
                ? 'бесплатно'
                : formatMinor(data.shippingPriceMinor)}{' '}
              · {data.pickupAvailable ? 'самовывоз' : 'без самовывоза'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link to="/seller/orders" className={buttonClass('primary', 'sm')}>
              Заказы мастерской
            </Link>
            {storefrontVisible ? (
              <Link to={`/shops/${data.slug}`} className={buttonClass('outline', 'sm')}>
                Открыть витрину
              </Link>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSettingsOpen((open) => !open)}
            >
              {settingsOpen ? 'Скрыть настройки' : 'Настройки мастерской'}
            </Button>
          </div>
        </div>

        {data.description ? (
          <p className="max-w-3xl text-sm leading-6">{data.description}</p>
        ) : (
          <p className="text-sm text-muted">
            Добавьте описание мастерской в настройках — оно появится на витрине.
          </p>
        )}
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="На витрине" value={products.data ? storefrontCount : '—'} />
        <StatCard label="Черновики" value={products.data ? draftCount : '—'} />
        <StatCard label="К отправке" value={orders.data ? toShipCount : '—'} />
        <StatCard label="Заказов всего" value={orders.data ? orders.data.length : '—'} />
      </section>
      {orders.error ? <ErrorBox error={orders.error} /> : null}

      {settingsOpen ? (
        <ShopSettingsForm shop={data} onClose={() => setSettingsOpen(false)} />
      ) : null}

      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <SectionTitle>Мои товары</SectionTitle>
          <span className="text-sm text-muted">
            {storefrontCount} на витрине · черновиков: {draftCount}
          </span>
        </div>
        <SellerProducts shopSlug={data.slug} />
      </section>

      <section className="space-y-3">
        <SectionTitle>Новый товар</SectionTitle>
        <p className="text-sm text-muted">
          Черновик появится в списке выше; на витрину он попадёт после публикации.
        </p>
        <ProductForm />
      </section>
    </div>
  );
}

function StatCard({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string | number;
}) {
  return (
    <div className="rounded-card border border-line bg-paper p-4">
      <div className="label-micro">{label}</div>
      <div className="mt-1 font-display text-3xl font-extrabold tabular-nums">{value}</div>
    </div>
  );
}

import { useState } from 'react';
import { Link } from 'react-router';
import { formatMinor } from '../../lib/money';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { ProductForm } from './ProductForm';
import { SellerProducts } from './SellerProducts';
import { ShopCreateForm } from './ShopCreateForm';
import { ShopSettingsForm } from './ShopSettingsForm';
import { useMyShop } from './queries';

export function SellerPage() {
  const shop = useMyShop();
  const [settingsOpen, setSettingsOpen] = useState(false);

  if (shop.isPending) {
    return <PageLoading />;
  }
  if (shop.error) {
    return <ErrorBox error={shop.error} />;
  }
  if (!shop.data) {
    return <ShopCreateForm />;
  }

  const data = shop.data;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-card border border-line bg-paper p-6">
        <div className="space-y-1">
          <h1 className="font-display text-2xl font-semibold tracking-tight">{data.name}</h1>
          <p className="text-sm text-muted">
            {data.status} · доставка{' '}
            {data.shippingPriceMinor === 0 ? 'бесплатно' : formatMinor(data.shippingPriceMinor)} ·{' '}
            {data.pickupAvailable ? 'самовывоз' : 'без самовывоза'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Link to="/seller/orders">Заказы мастерской →</Link>
          <Link to={`/shops/${data.slug}`}>Открыть витрину →</Link>
          <button
            type="button"
            onClick={() => setSettingsOpen((open) => !open)}
            className="rounded-card border border-line px-3 py-1.5 text-sm hover:bg-line/30"
          >
            {settingsOpen ? 'Скрыть настройки' : 'Настройки мастерской'}
          </button>
        </div>
      </header>

      {settingsOpen ? (
        <ShopSettingsForm shop={data} onClose={() => setSettingsOpen(false)} />
      ) : null}

      <section className="space-y-4">
        <h2 className="font-display text-xl font-semibold tracking-tight">Мои товары</h2>
        <SellerProducts shopSlug={data.slug} />
      </section>

      <section>
        <ProductForm />
      </section>
    </div>
  );
}

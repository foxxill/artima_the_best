import { Link } from 'react-router';
import { formatMinor } from '../../lib/money';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { ProductForm } from './ProductForm';
import { SellerProducts } from './SellerProducts';
import { ShopCreateForm } from './ShopCreateForm';
import { useMyShop } from './queries';

export function SellerPage() {
  const shop = useMyShop();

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
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-stone-200 bg-white p-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{data.name}</h1>
          <p className="text-sm text-stone-500">
            {data.status} · доставка{' '}
            {data.shippingPriceMinor === 0 ? 'бесплатно' : formatMinor(data.shippingPriceMinor)} ·{' '}
            {data.pickupAvailable ? 'самовывоз' : 'без самовывоза'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <Link to="/seller/orders">Заказы мастерской →</Link>
          <Link to={`/shops/${data.slug}`}>Открыть витрину →</Link>
        </div>
      </header>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">Мои товары</h2>
        <SellerProducts shopSlug={data.slug} />
      </section>

      <section>
        <ProductForm />
      </section>
    </div>
  );
}

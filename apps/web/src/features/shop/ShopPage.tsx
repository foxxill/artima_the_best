import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { getShop } from '../../api/shops';
import { brandTermsPath } from '../../app/paths';
import { formatMinor } from '../../lib/money';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { SystemPage } from '../../ui/SystemPage';
import { ProductGrid } from '../catalog/ProductGrid';
import { useProductList } from '../catalog/queries';
import { FollowButton } from '../community/FollowButton';
import { SystemErrorPage } from '../system/SystemErrorPage';
import { ClosingNotice, VacationNotice } from './ShopStatusNotice';
import { SuspendedShop, shopNameFromDetails } from './SuspendedShop';

/**
 * Brand Space (`PUB-08`, `D-07`): `/b/{brand}`. Полный редактор блоков — этап 4.4,
 * сейчас — профиль бренда, статус отпуска и товары.
 */
export function ShopPage() {
  const { brand = '' } = useParams<{ brand: string }>();

  const shop = useQuery({
    queryKey: ['shop', brand],
    queryFn: () => getShop(brand),
    enabled: brand !== '',
    retry: false,
  });
  const products = useProductList({ shop: brand, inStock: false }, brand !== '');
  const items = products.data?.pages.flatMap((page) => page.items) ?? [];

  if (shop.isPending) {
    return <PageLoading />;
  }
  if (shop.error) {
    // `410 SHOP_SUSPENDED` (этап 3.6): публичное состояние `SYS-10`.
    if (shop.error instanceof ApiError && shop.error.code === 'SHOP_SUSPENDED') {
      return <SuspendedShop shopName={shopNameFromDetails(shop.error.details)} />;
    }
    if (shop.error instanceof ApiError && shop.error.code === 'SHOP_NOT_FOUND') {
      return (
        <SystemPage
          code="404"
          title="Бренд не найден"
          description="Такого бренда нет на витрине — возможно, он скрыт или ещё не прошёл допуск."
        >
          <Link to="/brands">Все бренды →</Link>
        </SystemPage>
      );
    }
    return <SystemErrorPage error={shop.error} />;
  }
  if (!shop.data) {
    return null;
  }

  const data = shop.data;

  return (
    <div className="space-y-8">
      <Breadcrumbs items={[{ label: 'Бренды', to: '/brands' }, { label: data.name }]} />
      {data.coverUrl ? (
        <div className="overflow-hidden rounded-card border border-line">
          <img
            src={data.coverUrl}
            alt={`Обложка бренда ${data.name}`}
            width={1200}
            height={600}
            decoding="async"
            className="h-40 w-full object-cover sm:h-56"
          />
        </div>
      ) : null}

      <header className="flex flex-col gap-4 rounded-card border border-line bg-paper p-6 sm:flex-row sm:items-center">
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-full bg-line/40">
          {data.logoUrl ? (
            <img
              src={data.logoUrl}
              alt={data.name}
              width={96}
              height={96}
              decoding="async"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-xs text-muted">
              лого
            </div>
          )}
        </div>
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">{data.name}</h1>
            <FollowButton shopId={data.id} />
          </div>
          <p className="text-sm text-muted">
            {data.city ?? 'Город не указан'} · {data.pickupAvailable ? 'самовывоз' : 'без самовывоза'}{' '}
            · доставка{' '}
            {data.shippingPriceMinor === 0 ? 'бесплатно' : formatMinor(data.shippingPriceMinor)}
          </p>
          {data.specialization ? (
            <p className="text-sm font-medium text-ink">{data.specialization}</p>
          ) : null}
          {data.description ? (
            <p className="max-w-2xl text-sm leading-6 text-ink">{data.description}</p>
          ) : null}
          <p className="text-sm">
            <Link
              to={brandTermsPath(data.slug)}
              className="text-ink underline underline-offset-4"
            >
              Условия бренда: доставка, возврат, производство →
            </Link>
          </p>
        </div>
      </header>

      {/* Статус отпуска (`BRD-13`, этап 3.6) и блокировка новых заказов. */}
      {data.vacation ? (
        <VacationNotice vacation={data.vacation} acceptingOrders={data.acceptingOrders} />
      ) : data.acceptingOrders ? null : (
        <ClosingNotice />
      )}

      {data.story ? (
        <section className="rounded-card border border-line bg-paper p-5">
          <h2 className="label-micro">История бренда</h2>
          <p className="mt-2 max-w-3xl whitespace-pre-line text-sm leading-6 text-ink">
            {data.story}
          </p>
        </section>
      ) : null}

      {data.productionInfo || data.productionTerms ? (
        <section className="grid gap-4 md:grid-cols-2">
          {data.productionInfo ? (
            <div className="rounded-card border border-line bg-paper p-5">
              <h2 className="label-micro">Производство</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-ink">
                {data.productionInfo}
              </p>
            </div>
          ) : null}
          {data.productionTerms ? (
            <div className="rounded-card border border-line bg-paper p-5">
              <h2 className="label-micro">Условия производства</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-6 text-ink">
                {data.productionTerms}
              </p>
            </div>
          ) : null}
        </section>
      ) : null}

      {data.returnPolicy ? (
        <section className="rounded-card border border-line bg-paper p-5">
          <h2 className="label-micro">Условия возврата</h2>
          <p className="mt-2 max-w-3xl whitespace-pre-line text-sm leading-6 text-ink">
            {data.returnPolicy}
          </p>
        </section>
      ) : null}

      {data.websiteUrl || data.socialLinks.length > 0 ? (
        <section className="rounded-card border border-line bg-paper p-5">
          <h2 className="label-micro">Ссылки</h2>
          <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {data.websiteUrl ? (
              <li>
                <a
                  href={data.websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-4 hover:text-signal"
                >
                  Сайт бренда
                </a>
              </li>
            ) : null}
            {data.socialLinks.map((link) => (
              <li key={link}>
                <a
                  href={link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-4 hover:text-signal"
                >
                  {linkLabel(link)}
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="space-y-6">
        <h2 className="font-display text-xl font-semibold tracking-tight">Товары бренда</h2>

        {products.isPending ? <PageLoading /> : null}
        {products.error ? <ErrorBox error={products.error} /> : null}
        {products.data && items.length === 0 ? (
          <EmptyState>Бренд ещё не опубликовал товары.</EmptyState>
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

/** Подпись ссылки: домен без схемы, чтобы список ссылок читался компактно. */
function linkLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

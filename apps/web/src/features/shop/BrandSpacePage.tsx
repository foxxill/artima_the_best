import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { ApiError } from '../../api/client';
import { getBrandSpace } from '../../api/brands';
import { brandAboutPath, brandPath, brandTermsPath } from '../../app/paths';
import { formatMinor } from '../../lib/money';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { Seo } from '../../ui/Seo';
import { SystemPage } from '../../ui/SystemPage';
import { ProductGrid } from '../catalog/ProductGrid';
import { useProductList } from '../catalog/queries';
import { FollowButton } from '../community/FollowButton';
import { SystemErrorPage } from '../system/SystemErrorPage';
import { blockMediaAlt, BrandBlocks } from './BrandBlocks';
import { ClosingNotice, VacationNotice } from './ShopStatusNotice';
import { SuspendedShop, shopNameFromDetails } from './SuspendedShop';

/**
 * Brand Space (`PUB-08`, этап 4.4): `/b/{brand}`. Обложка, лого, название,
 * специализация, значок «Бренд проверен ARTIMA» (`BRD-12`), статус отпуска
 * (`BRD-13`), блоки редактора (`STU-04`) и товары бренда.
 */
export function BrandSpacePage() {
  const { brand = '' } = useParams<{ brand: string }>();

  const space = useQuery({
    queryKey: ['brand-space', brand],
    queryFn: () => getBrandSpace(brand),
    enabled: brand !== '',
    retry: false,
  });
  const products = useProductList({ shop: brand, inStock: false }, brand !== '');
  const items = products.data?.pages.flatMap((page) => page.items) ?? [];

  if (space.isPending) {
    return <PageLoading />;
  }
  if (space.error) {
    // `410 SHOP_SUSPENDED` (этап 3.6): публичное состояние `SYS-10`.
    if (space.error instanceof ApiError && space.error.code === 'SHOP_SUSPENDED') {
      return <SuspendedShop shopName={shopNameFromDetails(space.error.details)} />;
    }
    if (space.error instanceof ApiError && space.error.code === 'SHOP_NOT_FOUND') {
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
    return <SystemErrorPage error={space.error} />;
  }
  if (!space.data) {
    return null;
  }

  const data = space.data;
  const cover = data.blocks.find((block) => block.type === 'COVER') ?? null;
  const coverImage = cover?.media[0]?.url ?? data.coverUrl;
  const coverText = cover?.content?.textColor ?? '#ffffff';
  const coverOverlay = cover?.content?.overlayColor ?? '#111111';

  return (
    <div className="space-y-8">
      {/* OG-превью и canonical бренда (`SOC-11`, `SYSF-06`, этап 4.7). */}
      <Seo
        title={data.name}
        description={data.description ?? data.specialization}
        image={coverImage ?? data.logoUrl}
        canonicalPath={brandPath(data.slug)}
      />
      <Breadcrumbs items={[{ label: 'Бренды', to: '/brands' }, { label: data.name }]} />

      {coverImage ? (
        <div className="relative overflow-hidden rounded-card border border-line">
          <img
            src={coverImage}
            alt={cover ? blockMediaAlt(cover, 0) : `Обложка бренда ${data.name}`}
            width={1200}
            height={600}
            decoding="async"
            className="h-40 w-full object-cover sm:h-56"
          />
          {cover?.title || cover?.body ? (
            <div
              className="absolute inset-x-0 bottom-0 space-y-1 p-5"
              style={{ backgroundColor: `${coverOverlay}cc`, color: coverText }}
            >
              {cover.title ? <p className="font-display text-xl font-bold">{cover.title}</p> : null}
              {cover.body ? <p className="max-w-2xl text-sm leading-6">{cover.body}</p> : null}
            </div>
          ) : null}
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
            <div className="flex h-full items-center justify-center text-xs text-ink/70">лого</div>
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
          {data.brand.verified ? (
            <p className="max-w-2xl text-sm text-ink">
              <span className="font-medium">Бренд проверен ARTIMA</span>
              <span className="text-muted">
                {' '}
                — проверены идентичность, авторство по портфолио и способность исполнять заказы.
                Это не гарантия качества каждого изделия.
              </span>
            </p>
          ) : null}
          <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <Link to={brandAboutPath(data.slug)} className="text-ink underline underline-offset-4">
              О бренде и процессе →
            </Link>
            <Link to={brandTermsPath(data.slug)} className="text-ink underline underline-offset-4">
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

      <BrandBlocks blocks={data.blocks} />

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

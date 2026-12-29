import { useQuery } from '@tanstack/react-query';
import { Navigate, useLocation } from 'react-router';
import { getHome } from '../../api/home';
import { legacyCatalogTarget } from '../../app/paths';
import { useFlag } from '../../app/SystemFlagsProvider';
import { ErrorBox, ProductGridLoading } from '../../ui/PageState';
import { Seo } from '../../ui/Seo';
import { RecommendationsBlock } from '../recommendations/RecommendationsBlock';
import { CategoryStrip } from './CategoryStrip';
import { FeaturedProducts } from './FeaturedProducts';
import { Hero } from './Hero';
import { HomeSlots } from './HomeSlots';
import { NewBrandsBlock } from './NewBrandsBlock';
import { PromoBanners } from './PromoBanners';
import { RecentlyViewed } from './RecentlyViewed';

const FALLBACK_GRID = 'grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5';

/**
 * Главная витрина ARTIMA (`PUB-01`, этап 4.6): слоты редакции из админки (`ADM-27`)
 * идут в заданном порядке; если слотов нет или они пусты — фолбэк `GET /api/home`
 * (новинки, новые бренды, подборки). Поиск и разделы живут на своих адресах (`D-07`):
 * старые ссылки вида `/?category=dom` и `/?q=…` перенаправляются на канонический адрес.
 * Промо и рекомендации скрываются флагами из `GET /api/system/status` (этап 0.3).
 */
export function HomePage() {
  const location = useLocation();
  const promoEnabled = useFlag('web.home.promo');
  const recommendationsEnabled = useFlag('web.home.recommendations');
  const home = useQuery({ queryKey: ['home'], queryFn: getHome });
  if (location.search.length > 1) {
    return <Navigate to={legacyCatalogTarget(location.search)} replace />;
  }

  const slots = home.data?.slots ?? [];
  const fallback = home.data?.fallback;
  const hasSlots = slots.length > 0;

  return (
    <div className="space-y-14 pb-4">
      {/* Главная — канонический корень сайта (`SYSF-06`, этап 4.7). */}
      <Seo canonicalPath="/" />
      <Hero />
      <CategoryStrip />
      {home.isPending ? <ProductGridLoading count={5} className={FALLBACK_GRID} /> : null}
      {home.error ? <ErrorBox error={home.error} /> : null}
      {hasSlots ? <HomeSlots slots={slots} /> : null}
      {home.data && !hasSlots && fallback ? (
        <>
          <FeaturedProducts items={fallback.newProducts} />
          <NewBrandsBlock items={fallback.newBrands} />
        </>
      ) : null}
      {promoEnabled ? (
        <PromoBanners collections={hasSlots ? [] : (fallback?.collections ?? [])} />
      ) : null}
      {recommendationsEnabled ? <RecommendationsBlock /> : null}
      <RecentlyViewed />
    </div>
  );
}

import { Navigate, useLocation } from 'react-router';
import { legacyCatalogTarget } from '../../app/paths';
import { useFlag } from '../../app/SystemFlagsProvider';
import { RecommendationsBlock } from '../recommendations/RecommendationsBlock';
import { CategoryStrip } from './CategoryStrip';
import { FeaturedProducts } from './FeaturedProducts';
import { Hero } from './Hero';
import { PromoBanners } from './PromoBanners';

/**
 * Главная витрина ARTIMA. Поиск и разделы живут на своих адресах (`D-07`, этап 4.1):
 * старые ссылки вида `/?category=dom` и `/?q=…` перенаправляются на канонический адрес.
 * Промо и рекомендации скрываются флагами из `GET /api/system/status` (этап 0.3).
 */
export function HomePage() {
  const location = useLocation();
  const promoEnabled = useFlag('web.home.promo');
  const recommendationsEnabled = useFlag('web.home.recommendations');
  if (location.search.length > 1) {
    return <Navigate to={legacyCatalogTarget(location.search)} replace />;
  }

  return (
    <div className="space-y-14 pb-4">
      <Hero />
      <CategoryStrip />
      <FeaturedProducts />
      {promoEnabled ? <PromoBanners /> : null}
      {recommendationsEnabled ? <RecommendationsBlock /> : null}
    </div>
  );
}

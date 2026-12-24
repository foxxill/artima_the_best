import { Navigate, useLocation } from 'react-router';
import { RecommendationsBlock } from '../recommendations/RecommendationsBlock';
import { CategoryStrip } from './CategoryStrip';
import { FeaturedProducts } from './FeaturedProducts';
import { Hero } from './Hero';
import { PromoBanners } from './PromoBanners';

/**
 * Главная витрина ARTIMA. Поиск и фильтры живут на `/catalog`, поэтому старые ссылки
 * вида `/?category=dom` и `/?q=…` перенаправляются туда же с теми же параметрами.
 */
export function HomePage() {
  const location = useLocation();
  if (location.search.length > 1) {
    return <Navigate to={`/catalog${location.search}`} replace />;
  }

  return (
    <div className="space-y-14 pb-4">
      <Hero />
      <CategoryStrip />
      <FeaturedProducts />
      <PromoBanners />
      <RecommendationsBlock />
    </div>
  );
}

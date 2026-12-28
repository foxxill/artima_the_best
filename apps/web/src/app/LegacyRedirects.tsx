import { Navigate, useLocation, useParams } from 'react-router';
import { brandPath, legacyCatalogTarget } from './paths';

/**
 * Старый адрес каталога `/catalog` (`D-07`, этап 4.1): карта параметров — в
 * `legacyCatalogTarget`; редирект заменяет адрес каноническим (`replace`).
 */
export function LegacyCatalogRedirect() {
  const location = useLocation();
  return <Navigate to={legacyCatalogTarget(location.search)} replace />;
}

/** Старый адрес бренда `/shops/{slug}` (`D-07`, этап 4.1) → `/b/{brand}`. */
export function LegacyShopRedirect() {
  const { shopSlug = '' } = useParams<{ shopSlug: string }>();
  const location = useLocation();
  return <Navigate to={`${brandPath(shopSlug)}${location.search}`} replace />;
}
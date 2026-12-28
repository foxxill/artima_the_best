import { useQuery } from '@tanstack/react-query';
import { getSimilarProducts, searchProducts } from '../../api/search';

/** Поиск — top-N по косинусу: пагинации нет (MVP §7.5). */
const SEARCH_LIMIT = 24;

export interface SearchFilters {
  readonly q: string;
  readonly category?: string;
  readonly minPriceMinor?: number;
  readonly maxPriceMinor?: number;
  readonly inStock: boolean;
}

export function useSearchProducts(filters: SearchFilters) {
  return useQuery({
    queryKey: ['search', filters] as const,
    queryFn: () => searchProducts({ ...filters, limit: SEARCH_LIMIT }),
    enabled: filters.q.length > 0,
    retry: false,
  });
}

/**
 * Похожие товары (`PDP-15`): `limit` передаётся только когда задан — блок на PDP
 * просит до 12, остальные экраны живут на серверном значении по умолчанию.
 */
export function useSimilarProducts(productId: string, limit?: number) {
  return useQuery({
    queryKey: ['similar', productId, limit ?? 'default'] as const,
    queryFn: () => (limit === undefined ? getSimilarProducts(productId) : getSimilarProducts(productId, limit)),
    enabled: productId !== '',
    retry: false,
    staleTime: 60_000,
  });
}

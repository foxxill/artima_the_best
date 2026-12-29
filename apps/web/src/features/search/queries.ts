import { useQuery } from '@tanstack/react-query';
import {
  getImageSearch,
  getSearchMeta,
  getSearchSuggest,
  getSimilarProducts,
  searchProducts,
} from '../../api/search';

/** Поиск — top-N по RRF: пагинации нет (MVP §7.5). */
const SEARCH_LIMIT = 24;

export interface SearchFilters {
  readonly q: string;
  readonly category?: string;
  readonly minPriceMinor?: number;
  readonly maxPriceMinor?: number;
  readonly inStock: boolean;
  /** Коды снятых чипов: `category`, `price` или код определения (этап 5.1). */
  readonly skip?: readonly string[];
}

export function useSearchProducts(filters: SearchFilters) {
  return useQuery({
    queryKey: ['search', filters] as const,
    queryFn: () => searchProducts({ ...filters, limit: SEARCH_LIMIT }),
    enabled: filters.q.length > 0,
    retry: false,
  });
}

/** Чипы атрибутов с уверенностью (`AI-F04`, этап 5.1): без выдачи и без модели. */
export function useSearchMeta(q: string, skip: readonly string[] = []) {
  return useQuery({
    queryKey: ['search-meta', q, skip] as const,
    queryFn: () => getSearchMeta(q, skip),
    enabled: q.length > 0,
    retry: false,
    staleTime: 60_000,
  });
}

/** Подсказки строки поиска (`AI-F02`, этап 5.1): запросы, категории, бренды, материалы. */
export function useSearchSuggest(q: string) {
  const trimmed = q.trim();
  return useQuery({
    queryKey: ['search-suggest', trimmed] as const,
    queryFn: () => getSearchSuggest(trimmed),
    enabled: trimmed.length >= 2,
    retry: false,
    staleTime: 30_000,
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

/** Визуальный поиск (`AI-F05`, этап 5.2): выдача по сохранённому референсу. */
export function useImageSearch(refId: string) {
  return useQuery({
    queryKey: ['search-image', refId] as const,
    queryFn: () => getImageSearch(refId),
    enabled: refId !== '',
    retry: false,
    staleTime: 60_000,
  });
}

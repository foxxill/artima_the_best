import { apiRequest } from './client';
import type { SearchResponse, SimilarResponse } from './search-types';

export interface SearchQuery {
  readonly q: string;
  readonly category?: string;
  readonly minPriceMinor?: number;
  readonly maxPriceMinor?: number;
  readonly inStock?: boolean;
  readonly limit?: number;
}

export function searchProducts(query: SearchQuery): Promise<SearchResponse> {
  const params = new URLSearchParams({ q: query.q });
  if (query.category) params.set('category', query.category);
  if (query.minPriceMinor !== undefined) params.set('minPriceMinor', String(query.minPriceMinor));
  if (query.maxPriceMinor !== undefined) params.set('maxPriceMinor', String(query.maxPriceMinor));
  if (query.inStock) params.set('inStock', 'true');
  if (query.limit !== undefined) params.set('limit', String(query.limit));

  return apiRequest<SearchResponse>(`/search?${params.toString()}`);
}

export function getSimilarProducts(
  productId: string,
  limit = 6,
): Promise<SimilarResponse> {
  return apiRequest<SimilarResponse>(
    `/products/${encodeURIComponent(productId)}/similar?limit=${String(limit)}`,
  );
}

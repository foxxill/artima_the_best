import { apiRequest } from './client';
import type { Category, ListingSort, ProductCard, ProductPage } from './types';

export interface CatalogQuery {
  readonly category?: string;
  readonly shop?: string;
  /** OR-семантика: товар подходит, если есть хотя бы один тег. */
  readonly tags?: readonly string[];
  readonly sort?: ListingSort;
  readonly minPriceMinor?: number;
  readonly maxPriceMinor?: number;
  readonly inStock?: boolean;
  readonly cursor?: string;
  readonly limit?: number;
}

export function listCategories(): Promise<Category[]> {
  return apiRequest<Category[]>('/categories');
}

export function listProducts(query: CatalogQuery = {}): Promise<ProductPage> {
  const params = new URLSearchParams();
  if (query.category) params.set('category', query.category);
  if (query.shop) params.set('shop', query.shop);
  if (query.tags && query.tags.length > 0) params.set('tags', query.tags.join(','));
  if (query.sort && query.sort !== 'new') params.set('sort', query.sort);
  if (query.minPriceMinor !== undefined) params.set('minPriceMinor', String(query.minPriceMinor));
  if (query.maxPriceMinor !== undefined) params.set('maxPriceMinor', String(query.maxPriceMinor));
  if (query.inStock) params.set('inStock', 'true');
  if (query.cursor) params.set('cursor', query.cursor);
  if (query.limit !== undefined) params.set('limit', String(query.limit));

  const search = params.toString();
  return apiRequest<ProductPage>(`/products${search ? `?${search}` : ''}`);
}

export function getProductCard(shopSlug: string, productSlug: string): Promise<ProductCard> {
  return apiRequest<ProductCard>(
    `/shops/${encodeURIComponent(shopSlug)}/products/${encodeURIComponent(productSlug)}`,
  );
}

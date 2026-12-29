import { apiRequest } from './client';
import type {
  SearchFeedbackInput,
  SearchMeta,
  SearchResponse,
  SearchSuggestResponse,
  SimilarResponse,
  VisualSearchResponse,
} from './search-types';

export interface SearchQuery {
  readonly q: string;
  readonly category?: string;
  readonly minPriceMinor?: number;
  readonly maxPriceMinor?: number;
  readonly inStock?: boolean;
  readonly limit?: number;
  /** Явные фильтры по характеристикам (этап 5.1): код определения → slug'и опций. */
  readonly attributes?: Readonly<Record<string, readonly string[]>>;
  /** Коды снятых чипов: `category`, `price` или код определения. */
  readonly skip?: readonly string[];
}

export function searchProducts(query: SearchQuery): Promise<SearchResponse> {
  const params = new URLSearchParams({ q: query.q });
  if (query.category) params.set('category', query.category);
  if (query.minPriceMinor !== undefined) params.set('minPriceMinor', String(query.minPriceMinor));
  if (query.maxPriceMinor !== undefined) params.set('maxPriceMinor', String(query.maxPriceMinor));
  if (query.inStock) params.set('inStock', 'true');
  if (query.limit !== undefined) params.set('limit', String(query.limit));
  if (query.skip && query.skip.length > 0) params.set('skip', query.skip.join(','));
  for (const [code, values] of Object.entries(query.attributes ?? {})) {
    if (values.length > 0) params.set(`attr[${code}]`, values.join(','));
  }

  return apiRequest<SearchResponse>(`/search?${params.toString()}`);
}

/** Чипы атрибутов с уверенностью без выдачи (`AI-F04`, этап 5.1). */
export function getSearchMeta(q: string, skip: readonly string[] = []): Promise<SearchMeta> {
  const params = new URLSearchParams({ q });
  if (skip.length > 0) params.set('skip', skip.join(','));
  return apiRequest<SearchMeta>(`/search/meta?${params.toString()}`);
}

/** Подсказки строки поиска (`AI-F02`, этап 5.1). */
export function getSearchSuggest(q: string, limit = 5): Promise<SearchSuggestResponse> {
  const params = new URLSearchParams({ q, limit: String(limit) });
  return apiRequest<SearchSuggestResponse>(`/search/suggest?${params.toString()}`);
}

export function getSimilarProducts(
  productId: string,
  limit = 6,
): Promise<SimilarResponse> {
  return apiRequest<SimilarResponse>(
    `/products/${encodeURIComponent(productId)}/similar?limit=${String(limit)}`,
  );
}

/** Область интереса на фото (`AI-03`, этап 5.2): доли кадра 0…1. */
export interface ImageCrop {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface ImageSearchInput {
  /** Файл, загруженный двухфазно с `purpose: SEARCH_REFERENCE`. */
  readonly mediaId: string;
  readonly crop?: ImageCrop;
}

/** Визуальный поиск (`AI-F05`, этап 5.2): признаки кадра и похожие товары. */
export function searchByImage(input: ImageSearchInput): Promise<VisualSearchResponse> {
  return apiRequest<VisualSearchResponse>('/search/image', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** Выдача по сохранённому референсу: пересчитывается на сервере при каждом открытии. */
export function getImageSearch(refId: string): Promise<VisualSearchResponse> {
  return apiRequest<VisualSearchResponse>(`/search/image/${encodeURIComponent(refId)}`);
}

/** Удаление референса (`AI-F05`, §6.4): файл и вектор уходят вместе. */
export function deleteImageSearch(refId: string): Promise<void> {
  return apiRequest<void>(`/search/image/${encodeURIComponent(refId)}`, { method: 'DELETE' });
}

/** Обратная связь по выдаче (`AI-F10`, этап 5.3): «полезно / не то» + причина. */
export function sendSearchFeedback(input: SearchFeedbackInput): Promise<{ readonly id: string }> {
  return apiRequest<{ readonly id: string }>('/search/feedback', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

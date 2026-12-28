import { apiRequest } from './client';
import type {
  BrandAboutView,
  BrandDirectoryResponse,
  BrandSpaceView,
  BrandTermsView,
  NewBrandsResponse,
} from './types';

/** Brand Space (`PUB-08`, этап 4.4): витрина бренда с опубликованными блоками. */
export function getBrandSpace(slug: string): Promise<BrandSpaceView> {
  return apiRequest<BrandSpaceView>(`/brands/${encodeURIComponent(slug)}`);
}

/** «О бренде и процессе» (`PUB-10`): история, процесс, команда, мастерская, ссылки. */
export function getBrandAbout(slug: string): Promise<BrandAboutView> {
  return apiRequest<BrandAboutView>(`/brands/${encodeURIComponent(slug)}/about`);
}

/** Условия бренда (`PUB-11`): доставка, возврат, производство и юрлицо продавца. */
export function getBrandTerms(slug: string): Promise<BrandTermsView> {
  return apiRequest<BrandTermsView>(`/brands/${encodeURIComponent(slug)}/terms`);
}

/** Фильтры директории брендов (`PUB-07`, `CAT-15`, этап 4.5). */
export interface BrandDirectoryQuery {
  readonly category?: string;
  readonly city?: string;
  readonly newOnly?: boolean;
  readonly q?: string;
}

/** Директория брендов: A–Z, фильтры по категории, городу, «новым» и поиск. */
export function listBrandDirectory(
  query: BrandDirectoryQuery = {},
): Promise<BrandDirectoryResponse> {
  const params = new URLSearchParams();
  if (query.category) params.set('category', query.category);
  if (query.city) params.set('city', query.city);
  if (query.newOnly) params.set('new', 'true');
  if (query.q) params.set('q', query.q);
  const search = params.toString();
  return apiRequest<BrandDirectoryResponse>(`/brands${search ? `?${search}` : ''}`);
}

/** «Новые бренды» (`PUB-14`, `CAT-14`): допущенные за 90 дней, с мини-витринами. */
export function listNewBrands(): Promise<NewBrandsResponse> {
  return apiRequest<NewBrandsResponse>('/new-brands');
}

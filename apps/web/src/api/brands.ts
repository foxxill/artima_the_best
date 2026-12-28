import { apiRequest } from './client';
import type { BrandAboutView, BrandSpaceView, BrandTermsView } from './types';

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

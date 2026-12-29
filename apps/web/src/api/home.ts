import { apiRequest } from './client';
import type {
  AdminStorefront,
  HomeView,
  StorefrontPlace,
  StorefrontSlotInput,
} from './types';

/** Главная витрина (`PUB-01`, этап 4.6): слоты редакции и фолбэк. */
export function getHome(): Promise<HomeView> {
  return apiRequest<HomeView>('/home');
}

function placePath(place: StorefrontPlace): string {
  return place === 'HOME' ? 'home' : 'category';
}

function categoryQuery(category?: string): string {
  return category ? `?category=${encodeURIComponent(category)}` : '';
}

/** Слоты места в админке (`ADM-27`): `place` — главная или категория. */
export function getAdminStorefront(
  place: StorefrontPlace,
  category?: string,
): Promise<AdminStorefront> {
  return apiRequest<AdminStorefront>(
    `/admin/storefronts/${placePath(place)}${categoryQuery(category)}`,
  );
}

/** Полная замена слотов места: порядок массива = порядок блоков на витрине. */
export function saveAdminStorefront(
  place: StorefrontPlace,
  category: string | undefined,
  slots: readonly StorefrontSlotInput[],
): Promise<AdminStorefront> {
  return apiRequest<AdminStorefront>(
    `/admin/storefronts/${placePath(place)}${categoryQuery(category)}`,
    {
      method: 'PUT',
      body: JSON.stringify({ slots }),
    },
  );
}

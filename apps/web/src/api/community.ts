import { apiRequest } from './client';
import type { FollowsView, ProductListItem } from './types';

/** Избранные товары текущего покупателя: только видимые, сначала новые (этап 8). */
export function listFavorites(): Promise<ProductListItem[]> {
  return apiRequest<ProductListItem[]>('/me/favorites');
}

/** Повторное добавление идемпотентно: API отвечает `204`. */
export function addFavorite(productId: string): Promise<void> {
  return apiRequest<void>(`/me/favorites/${encodeURIComponent(productId)}`, { method: 'PUT' });
}

/** Удаление отсутствующей записи тоже `204`: кнопка всегда возвращает согласованное состояние. */
export function removeFavorite(productId: string): Promise<void> {
  return apiRequest<void>(`/me/favorites/${encodeURIComponent(productId)}`, { method: 'DELETE' });
}

/** Подписки покупателя: публичные бренды и их новинки (до 24 товаров). */
export function getFollows(): Promise<FollowsView> {
  return apiRequest<FollowsView>('/me/follows');
}

export function followShop(shopId: string): Promise<void> {
  return apiRequest<void>(`/me/follows/${encodeURIComponent(shopId)}`, { method: 'PUT' });
}

export function unfollowShop(shopId: string): Promise<void> {
  return apiRequest<void>(`/me/follows/${encodeURIComponent(shopId)}`, { method: 'DELETE' });
}

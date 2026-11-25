import { ApiError, apiRequest } from './client';
import type { CreateShopInput, Shop, ShopWithUserResponse } from './types';

export function getShop(slug: string): Promise<Shop> {
  return apiRequest<Shop>(`/shops/${encodeURIComponent(slug)}`);
}

/** `null` — мастерской ещё нет (404 `SHOP_NOT_FOUND`), это штатное состояние кабинета. */
export async function getMyShop(): Promise<Shop | null> {
  try {
    return await apiRequest<Shop>('/shops/me');
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export function createShop(body: CreateShopInput): Promise<ShopWithUserResponse> {
  return apiRequest<ShopWithUserResponse>('/shops', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function updateMyShop(patch: Partial<CreateShopInput>): Promise<Shop> {
  return apiRequest<Shop>('/shops/me', { method: 'PATCH', body: JSON.stringify(patch) });
}

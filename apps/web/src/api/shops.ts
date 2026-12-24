import { ApiError, apiRequest } from './client';
import type {
  BrandApplication,
  BrandApplicationInput,
  CreateShopInput,
  MyBrandApplication,
  PublicShop,
  Shop,
  ShopStatus,
  ShopWithUserResponse,
  UpdateShopInput,
} from './types';

export function getShop(slug: string): Promise<PublicShop> {
  return apiRequest<PublicShop>(`/shops/${encodeURIComponent(slug)}`);
}

/** Публичный список брендов для `/brands`: только активные и не скрытые, по имени. */
export function listShops(): Promise<PublicShop[]> {
  return apiRequest<PublicShop[]>('/shops');
}

/** `null` — бренда ещё нет (404 `SHOP_NOT_FOUND`), это штатное состояние кабинета. */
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

export function updateMyShop(patch: UpdateShopInput): Promise<Shop> {
  return apiRequest<Shop>('/shops/me', { method: 'PATCH', body: JSON.stringify(patch) });
}

export function getMyApplication(): Promise<MyBrandApplication> {
  return apiRequest<MyBrandApplication>('/shops/me/application');
}

export interface BrandApplicationResult {
  readonly status: ShopStatus;
  readonly application: BrandApplication;
}

export function submitBrandApplication(body: BrandApplicationInput): Promise<BrandApplicationResult> {
  return apiRequest<BrandApplicationResult>('/shops/me/application', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

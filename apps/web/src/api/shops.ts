import { ApiError, apiRequest } from './client';
import type {
  ApplicationMessage,
  ApplicationPayload,
  BrandApplication,
  CreateShopInput,
  MyBrandApplication,
  PublicApplication,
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

/** Автосохранение черновика мастера (этап 3.1): payload может быть неполным. */
export function saveApplicationDraft(payload: ApplicationPayload): Promise<BrandApplication> {
  return apiRequest<BrandApplication>('/shops/me/application/draft', {
    method: 'PUT',
    body: JSON.stringify({ payload }),
  });
}

export interface BrandApplicationResult {
  readonly status: ShopStatus;
  readonly application: BrandApplication;
}

/** Подача заявки: без `payload` сервер берёт сохранённый черновик. */
export function submitBrandApplication(
  payload?: ApplicationPayload,
): Promise<BrandApplicationResult> {
  return apiRequest<BrandApplicationResult>('/shops/me/application/submit', {
    method: 'POST',
    body: JSON.stringify(payload ? { payload } : {}),
  });
}

export function withdrawBrandApplication(): Promise<BrandApplication> {
  return apiRequest<BrandApplication>('/shops/me/application/withdraw', { method: 'POST' });
}

export function sendApplicationMessage(body: string): Promise<ApplicationMessage> {
  return apiRequest<ApplicationMessage>('/shops/me/application/messages', {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
}

/** Публичный статус заявки по токену из письма (PUB-26): вход не нужен. */
export function getPublicApplication(token: string): Promise<PublicApplication> {
  return apiRequest<PublicApplication>(`/applications/${encodeURIComponent(token)}`);
}

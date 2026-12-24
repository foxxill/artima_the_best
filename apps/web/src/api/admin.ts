import { apiRequest } from './client';
import type {
  AdminProductItem,
  AdminProductReview,
  BrandDecisionInput,
  BrandQueueItem,
  BrandReview,
  ProductModerationInput,
  ShopStatus,
  StaffMember,
  StaffRole,
} from './types';

export interface SetStaffRolesInput {
  readonly email: string;
  readonly roles: readonly StaffRole[];
}

export function listStaff(): Promise<StaffMember[]> {
  return apiRequest<StaffMember[]>('/admin/staff');
}

export function setStaffRoles(input: SetStaffRolesInput): Promise<StaffMember> {
  return apiRequest<StaffMember>('/admin/staff', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function listBrandQueue(status?: ShopStatus): Promise<BrandQueueItem[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  return apiRequest<BrandQueueItem[]>(`/admin/shops${query}`);
}

export function getBrandReview(shopId: string): Promise<BrandReview> {
  return apiRequest<BrandReview>(`/admin/shops/${encodeURIComponent(shopId)}`);
}

export function decideBrand(shopId: string, body: BrandDecisionInput): Promise<BrandReview> {
  return apiRequest<BrandReview>(`/admin/shops/${encodeURIComponent(shopId)}/decision`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export interface AdminProductListQuery {
  readonly shopId?: string;
  /** Подстрока названия или адреса товара. */
  readonly q?: string;
  /** `true` — только скрытые модератором, `false` — только видимые. */
  readonly hidden?: boolean;
}

export function listAdminProducts(query: AdminProductListQuery = {}): Promise<AdminProductItem[]> {
  const params = new URLSearchParams();
  if (query.shopId) {
    params.set('shopId', query.shopId);
  }
  if (query.q?.trim()) {
    params.set('q', query.q.trim());
  }
  if (query.hidden !== undefined) {
    params.set('hidden', query.hidden ? 'true' : 'false');
  }
  const search = params.toString();
  return apiRequest<AdminProductItem[]>(`/admin/products${search ? `?${search}` : ''}`);
}

export function getAdminProduct(productId: string): Promise<AdminProductReview> {
  return apiRequest<AdminProductReview>(`/admin/products/${encodeURIComponent(productId)}`);
}

export function hideProduct(
  productId: string,
  body: ProductModerationInput,
): Promise<AdminProductReview> {
  return apiRequest<AdminProductReview>(`/admin/products/${encodeURIComponent(productId)}/hide`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function restoreProduct(
  productId: string,
  body: ProductModerationInput,
): Promise<AdminProductReview> {
  return apiRequest<AdminProductReview>(
    `/admin/products/${encodeURIComponent(productId)}/restore`,
    {
      method: 'POST',
      body: JSON.stringify(body),
    },
  );
}

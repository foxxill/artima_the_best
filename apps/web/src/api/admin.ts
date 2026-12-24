import { apiRequest } from './client';
import type {
  BrandDecisionInput,
  BrandQueueItem,
  BrandReview,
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

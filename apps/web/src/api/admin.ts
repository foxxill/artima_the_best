import { apiRequest } from './client';
import type { StaffMember, StaffRole } from './types';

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

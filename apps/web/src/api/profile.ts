import { apiRequest } from './client';
import type { Profile } from './types';

export interface ProfilePatch {
  readonly displayName?: string | null;
  readonly phone?: string | null;
  readonly avatarUrl?: string | null;
}

export function getProfile(): Promise<Profile> {
  return apiRequest<Profile>('/profile');
}

export function updateProfile(patch: ProfilePatch): Promise<Profile> {
  return apiRequest<Profile>('/profile', { method: 'PATCH', body: JSON.stringify(patch) });
}

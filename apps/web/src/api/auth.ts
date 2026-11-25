import { ApiError, apiRequest } from './client';
import type { DevLoginResponse, MeResponse } from './types';

/** `null` — гость: 401 для `/auth/me` это нормальное состояние, а не ошибка. */
export async function getMe(): Promise<MeResponse | null> {
  try {
    return await apiRequest<MeResponse>('/auth/me');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      return null;
    }
    throw error;
  }
}

export function devLogin(email: string): Promise<DevLoginResponse> {
  return apiRequest<DevLoginResponse>('/auth/dev-login', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export function logout(): Promise<void> {
  return apiRequest<void>('/auth/logout', { method: 'POST' });
}

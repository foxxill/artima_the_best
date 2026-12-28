import { ApiError, apiRequest } from './client';
import type {
  AuthResponse,
  MeResponse,
  MfaChallengeResponse,
  MfaSetup,
  MfaVerify,
} from './types';

export interface LoginInput {
  readonly email: string;
  readonly password: string;
}

export interface RegisterInput {
  readonly email: string;
  readonly password: string;
}

/** Вход без 2FA отвечает сессией, с 2FA — одноразовым токеном подтверждения (`AUTH-06`). */
export type LoginResponse = AuthResponse | MfaChallengeResponse;

export type { MfaChallengeResponse };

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

export function login(input: LoginInput): Promise<LoginResponse> {
  return apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function register(input: RegisterInput): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function logout(): Promise<void> {
  return apiRequest<void>('/auth/logout', { method: 'POST' });
}

/** Второй шаг входа с 2FA: код из приложения (или резервный) в обмен на сессию. */
export function challengeMfa(input: {
  readonly challengeToken: string;
  readonly code: string;
}): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/auth/2fa/challenge', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** Начало подключения 2FA: секрет и `otpauth://`-ссылка для приложения-аутентификатора. */
export function setupMfa(): Promise<MfaSetup> {
  return apiRequest<MfaSetup>('/auth/2fa/setup', { method: 'POST' });
}

/** Подтверждение кода из приложения: включает 2FA и один раз отдаёт резервные коды. */
export function verifyMfa(code: string): Promise<MfaVerify> {
  return apiRequest<MfaVerify>('/auth/2fa/verify', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

/** Отключение 2FA по действующему коду; для обязательных ролей API ответит `409`. */
export function disableMfa(code: string): Promise<void> {
  return apiRequest<void>('/auth/2fa/disable', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

import { apiRequest } from './client';
import type { OnboardingView } from './types';

/** Онбординг бренда (этап 3.3): чек-лист, договор, KYC/KYB и go-live. */
export function getOnboarding(): Promise<OnboardingView> {
  return apiRequest<OnboardingView>('/studio/onboarding');
}

/** Принятие версии договора продавца (`STF-05`): повтор идемпотентен. */
export function acceptAgreement(version: string): Promise<OnboardingView> {
  return apiRequest<OnboardingView>(`/studio/documents/${encodeURIComponent(version)}/accept`, {
    method: 'POST',
  });
}

/** Старт KYC/KYB (`STF-04`): в fake-режиме `auto` проверка подтверждается сразу. */
export function startVerification(): Promise<OnboardingView> {
  return apiRequest<OnboardingView>('/studio/verification/start', { method: 'POST' });
}

/** Опрос статуса KYC/KYB: `action` — решение заглушки в режиме `manual` (`ST-03`). */
export function refreshVerification(action?: 'approve' | 'decline'): Promise<OnboardingView> {
  return apiRequest<OnboardingView>('/studio/verification/refresh', {
    method: 'POST',
    body: JSON.stringify(action ? { action } : {}),
  });
}

/** Отправка на go-live review (`STF-06`): без договора и KYC — `409 ONBOARDING_INCOMPLETE`. */
export function requestGoLive(): Promise<OnboardingView> {
  return apiRequest<OnboardingView>('/studio/go-live', { method: 'POST' });
}

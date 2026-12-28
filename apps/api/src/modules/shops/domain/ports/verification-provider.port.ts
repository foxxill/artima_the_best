import type { VerificationDocument, VerificationStatus } from '../verification.entity.js';

export type VerificationMode = 'auto' | 'manual';

/** Решение провайдера в fake-режиме `manual`: подтвердить или отклонить проверку. */
export type VerificationAction = 'approve' | 'decline';

export interface VerificationStartInput {
  readonly shopId: string;
  readonly brandName: string;
  readonly contactEmail: string | null;
}

export interface VerificationRefreshInput {
  readonly shopId: string;
  readonly providerReference: string | null;
  readonly currentStatus: VerificationStatus;
  /** Передаётся только в fake-режиме `manual`; в `auto` проверка подтверждается сама. */
  readonly action?: VerificationAction;
}

export interface VerificationSnapshot {
  readonly providerReference: string;
  readonly status: VerificationStatus;
  readonly documents: readonly VerificationDocument[];
}

/**
 * Порт KYC/KYB (этап 3.3, `STF-04`). `shops` зависит только от него; адаптер
 * (`fake` — заглушка `ST-03`, позже провайдер по `D-09`) живёт в `infrastructure`.
 */
export abstract class VerificationProvider {
  abstract readonly name: string;
  abstract readonly mode: VerificationMode;

  abstract start(input: VerificationStartInput): Promise<VerificationSnapshot>;

  /** Опрос статуса проверки: в fake-режиме `manual` решает переданное действие. */
  abstract refresh(input: VerificationRefreshInput): Promise<VerificationSnapshot>;
}

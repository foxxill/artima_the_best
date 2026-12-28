import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  ONBOARDING_STEPS,
  type OnboardingStep,
  type OnboardingStepCode,
} from './onboarding-checklist.js';

/**
 * Онбординг бренда до первой продажи (этап 3.3, PRODUCT_MAP §4.2, `STU-02`):
 * статус шагов считается из фактов бренда, а не хранится вручную.
 */

/** Шаги, без которых go-live невозможен (`STF-06`): договор и верификация. */
export const ONBOARDING_REQUIRED_STEPS: readonly OnboardingStepCode[] = [
  'AGREEMENT',
  'VERIFICATION',
];

/** Минимум опубликованных товаров для шага `PRODUCTS` (PRODUCT_MAP §4.2). */
export const ONBOARDING_MIN_PUBLISHED_PRODUCTS = 3;

/** Факты бренда, из которых считается статус шагов. */
export interface OnboardingFacts {
  readonly agreementAccepted: boolean;
  readonly verificationVerified: boolean;
  readonly brandSpaceFilled: boolean;
  readonly deliveryConfigured: boolean;
  readonly policiesFilled: boolean;
  readonly publishedProducts: number;
  readonly payoutsConnected: boolean;
  readonly twoFactorEnabled: boolean;
  readonly goLiveRequested: boolean;
}

export interface OnboardingProgress {
  readonly done: number;
  readonly total: number;
  readonly percent: number;
}

/** Статусы шагов из фактов: порядок и подписи — из `ONBOARDING_STEPS`. */
export function computeOnboardingSteps(facts: OnboardingFacts): OnboardingStep[] {
  const done: Readonly<Record<OnboardingStepCode, boolean>> = {
    AGREEMENT: facts.agreementAccepted,
    VERIFICATION: facts.verificationVerified,
    BRAND_SPACE: facts.brandSpaceFilled,
    DELIVERY: facts.deliveryConfigured,
    POLICIES: facts.policiesFilled,
    PRODUCTS: facts.publishedProducts >= ONBOARDING_MIN_PUBLISHED_PRODUCTS,
    PAYOUTS: facts.payoutsConnected,
    TWO_FACTOR: facts.twoFactorEnabled,
    GO_LIVE: facts.goLiveRequested,
  };
  return ONBOARDING_STEPS.map((step) => ({
    ...step,
    status: done[step.code] ? 'DONE' : 'PENDING',
  }));
}

export function onboardingProgress(steps: readonly OnboardingStep[]): OnboardingProgress {
  const total = steps.length;
  const done = steps.filter((step) => step.status === 'DONE').length;
  return { done, total, percent: total === 0 ? 0 : Math.round((done / total) * 100) };
}

/** Незакрытые обязательные шаги: их перечень уходит в `409 ONBOARDING_INCOMPLETE`. */
export function onboardingBlockers(steps: readonly OnboardingStep[]): OnboardingStepCode[] {
  return steps
    .filter((step) => step.status !== 'DONE' && ONBOARDING_REQUIRED_STEPS.includes(step.code))
    .map((step) => step.code);
}

/** Go-live без договора и верификации запрещён: `409 ONBOARDING_INCOMPLETE`. */
export function assertCanGoLive(steps: readonly OnboardingStep[]): void {
  const missing = onboardingBlockers(steps);
  if (missing.length === 0) {
    return;
  }
  throw DomainError.conflict('ONBOARDING_INCOMPLETE', 'Онбординг не завершён', {
    missing,
    openSteps: steps.filter((step) => step.status !== 'DONE').map((step) => step.code),
  });
}

/** Шаги изменились: запись в БД нужна только при расхождении. */
export function stepsChanged(
  stored: readonly OnboardingStep[],
  computed: readonly OnboardingStep[],
): boolean {
  if (stored.length !== computed.length) {
    return true;
  }
  return computed.some((step, index) => {
    const current = stored[index];
    return (
      current === undefined ||
      current.code !== step.code ||
      current.title !== step.title ||
      current.status !== step.status
    );
  });
}

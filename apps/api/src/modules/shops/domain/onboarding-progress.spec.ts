import { describe, expect, it } from 'vitest';
import { createOnboardingSteps, type OnboardingStep } from './onboarding-checklist.js';
import {
  ONBOARDING_MIN_PUBLISHED_PRODUCTS,
  ONBOARDING_REQUIRED_STEPS,
  assertCanGoLive,
  computeOnboardingSteps,
  onboardingBlockers,
  onboardingProgress,
  stepsChanged,
  type OnboardingFacts,
} from './onboarding-progress.js';

const emptyFacts: OnboardingFacts = {
  agreementAccepted: false,
  verificationVerified: false,
  brandSpaceFilled: false,
  deliveryConfigured: false,
  policiesFilled: false,
  publishedProducts: 0,
  payoutsConnected: false,
  twoFactorEnabled: false,
  goLiveRequested: false,
};

function stepsWith(codes: readonly string[]): OnboardingStep[] {
  return createOnboardingSteps().map((step) => ({
    ...step,
    status: codes.includes(step.code) ? 'DONE' : 'PENDING',
  }));
}

describe('онбординг бренда: прогресс и блокеры (этап 3.3)', () => {
  it('без фактов все девять шагов ждут выполнения', () => {
    const steps = computeOnboardingSteps(emptyFacts);

    expect(steps).toHaveLength(9);
    expect(steps.every((step) => step.status === 'PENDING')).toBe(true);
    expect(onboardingProgress(steps)).toEqual({ done: 0, total: 9, percent: 0 });
    expect(onboardingBlockers(steps)).toEqual(['AGREEMENT', 'VERIFICATION']);
  });

  it('факты закрывают свои шаги, порядок и подписи — из чек-листа', () => {
    const steps = computeOnboardingSteps({
      ...emptyFacts,
      agreementAccepted: true,
      verificationVerified: true,
      brandSpaceFilled: true,
      deliveryConfigured: true,
      policiesFilled: true,
      publishedProducts: ONBOARDING_MIN_PUBLISHED_PRODUCTS,
      goLiveRequested: true,
    });

    expect(steps.filter((step) => step.status === 'DONE').map((step) => step.code)).toEqual([
      'AGREEMENT',
      'VERIFICATION',
      'BRAND_SPACE',
      'DELIVERY',
      'POLICIES',
      'PRODUCTS',
      'GO_LIVE',
    ]);
    expect(steps[0]).toMatchObject({ code: 'AGREEMENT', title: 'Принять договор продавца' });
    expect(onboardingProgress(steps)).toEqual({ done: 7, total: 9, percent: 78 });
    expect(onboardingBlockers(steps)).toEqual([]);
  });

  it('двух товаров недостаточно для шага PRODUCTS', () => {
    const steps = computeOnboardingSteps({
      ...emptyFacts,
      publishedProducts: ONBOARDING_MIN_PUBLISHED_PRODUCTS - 1,
    });

    expect(steps.find((step) => step.code === 'PRODUCTS')?.status).toBe('PENDING');
  });

  it('go-live без договора и верификации — 409 ONBOARDING_INCOMPLETE с перечнем шагов', () => {
    const steps = stepsWith(['BRAND_SPACE', 'DELIVERY']);

    let error: unknown;
    try {
      assertCanGoLive(steps);
    } catch (caught) {
      error = caught;
    }

    expect(error).toMatchObject({
      code: 'ONBOARDING_INCOMPLETE',
      httpStatus: 409,
      meta: {
        missing: ['AGREEMENT', 'VERIFICATION'],
        openSteps: [
          'AGREEMENT',
          'VERIFICATION',
          'POLICIES',
          'PRODUCTS',
          'PAYOUTS',
          'TWO_FACTOR',
          'GO_LIVE',
        ],
      },
    });
  });

  it('go-live разрешён, когда обязательные шаги закрыты', () => {
    expect(ONBOARDING_REQUIRED_STEPS).toEqual(['AGREEMENT', 'VERIFICATION']);
    expect(() => assertCanGoLive(stepsWith(['AGREEMENT', 'VERIFICATION']))).not.toThrow();
  });

  it('stepsChanged замечает смену статуса и длины, но не лишний пересчёт', () => {
    const stored = createOnboardingSteps();
    const same = computeOnboardingSteps(emptyFacts);
    const changed = computeOnboardingSteps({ ...emptyFacts, agreementAccepted: true });

    expect(stepsChanged(stored, same)).toBe(false);
    expect(stepsChanged(stored, changed)).toBe(true);
    expect(stepsChanged([], same)).toBe(true);
  });
});

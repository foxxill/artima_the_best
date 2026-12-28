import { describe, expect, it } from 'vitest';
import {
  ONBOARDING_STEPS,
  createOnboardingSteps,
  parseOnboardingSteps,
} from './onboarding-checklist.js';

describe('онбординг-чек-лист бренда (этап 3.2)', () => {
  it('девять шагов PRODUCT_MAP §4.2 в порядке карты', () => {
    expect(ONBOARDING_STEPS.map((step) => step.code)).toEqual([
      'AGREEMENT',
      'VERIFICATION',
      'BRAND_SPACE',
      'DELIVERY',
      'POLICIES',
      'PRODUCTS',
      'PAYOUTS',
      'TWO_FACTOR',
      'GO_LIVE',
    ]);
  });

  it('новый чек-лист: все шаги ждут выполнения', () => {
    const steps = createOnboardingSteps();
    expect(steps).toHaveLength(9);
    expect(steps.every((step) => step.status === 'PENDING')).toBe(true);
    expect(steps[0]).toMatchObject({ code: 'AGREEMENT', title: 'Принять договор продавца' });
  });

  it('parseOnboardingSteps читает JSON и отбрасывает чужие элементы', () => {
    expect(parseOnboardingSteps(null)).toEqual([]);
    expect(parseOnboardingSteps([{ code: 'UNKNOWN', title: 'x', status: 'PENDING' }])).toEqual([]);
    expect(
      parseOnboardingSteps([{ code: 'GO_LIVE', title: 'Отправить на go-live review', status: 'DONE' }]),
    ).toEqual([{ code: 'GO_LIVE', title: 'Отправить на go-live review', status: 'DONE' }]);
  });
});

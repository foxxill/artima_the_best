import type { OnboardingStep } from './onboarding-checklist.js';

/** Онбординг-чек-лист бренда (этап 3.2): один на бренд, создаётся при одобрении заявки. */
export interface OnboardingChecklist {
  readonly id: string;
  readonly shopId: string;
  readonly steps: readonly OnboardingStep[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

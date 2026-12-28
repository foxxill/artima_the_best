import type { OnboardingStep } from './onboarding-checklist.js';

/** Онбординг-чек-лист бренда (этап 3.2): один на бренд, создаётся при одобрении заявки. */
export interface OnboardingChecklist {
  readonly id: string;
  readonly shopId: string;
  readonly steps: readonly OnboardingStep[];
  /** Отправка на go-live review (этап 3.3, `STF-06`): шаг `GO_LIVE` закрыт. */
  readonly goLiveRequestedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

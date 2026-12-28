/**
 * Онбординг-чек-лист бренда (этап 3.2, PRODUCT_MAP §4.2, `STU-02`): девять шагов
 * до первой продажи. Создаётся при одобрении заявки; прогресс и API — этап 3.3.
 */
export const ONBOARDING_STEP_CODES = [
  'AGREEMENT',
  'VERIFICATION',
  'BRAND_SPACE',
  'DELIVERY',
  'POLICIES',
  'PRODUCTS',
  'PAYOUTS',
  'TWO_FACTOR',
  'GO_LIVE',
] as const;

export type OnboardingStepCode = (typeof ONBOARDING_STEP_CODES)[number];

export const ONBOARDING_STEP_STATUSES = ['PENDING', 'DONE'] as const;

export type OnboardingStepStatus = (typeof ONBOARDING_STEP_STATUSES)[number];

export interface OnboardingStep {
  readonly code: OnboardingStepCode;
  readonly title: string;
  readonly status: OnboardingStepStatus;
}

/** Шаги чек-листа в порядке PRODUCT_MAP §4.2. */
export const ONBOARDING_STEPS: readonly { readonly code: OnboardingStepCode; readonly title: string }[] =
  [
    { code: 'AGREEMENT', title: 'Принять договор продавца' },
    { code: 'VERIFICATION', title: 'Пройти KYC/KYB' },
    { code: 'BRAND_SPACE', title: 'Заполнить Brand Space: лого, обложка, история' },
    { code: 'DELIVERY', title: 'Настроить доставку' },
    { code: 'POLICIES', title: 'Задать политики возврата и изготовления' },
    { code: 'PRODUCTS', title: 'Добавить минимум 3 товара и пройти модерацию' },
    { code: 'PAYOUTS', title: 'Подключить выплаты' },
    { code: 'TWO_FACTOR', title: 'Включить 2FA' },
    { code: 'GO_LIVE', title: 'Отправить на go-live review' },
  ];

/** Новый чек-лист: все шаги ждут выполнения. */
export function createOnboardingSteps(): OnboardingStep[] {
  return ONBOARDING_STEPS.map((step) => ({ ...step, status: 'PENDING' }));
}

/** Шаги из JSON `OnboardingChecklist.steps`: чужая форма отбрасывается. */
export function parseOnboardingSteps(value: unknown): OnboardingStep[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const steps: OnboardingStep[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const record = item as Record<string, unknown>;
    if (
      typeof record.code === 'string' &&
      (ONBOARDING_STEP_CODES as readonly string[]).includes(record.code) &&
      typeof record.title === 'string' &&
      typeof record.status === 'string' &&
      (ONBOARDING_STEP_STATUSES as readonly string[]).includes(record.status)
    ) {
      steps.push({
        code: record.code as OnboardingStepCode,
        title: record.title,
        status: record.status as OnboardingStepStatus,
      });
    }
  }
  return steps;
}

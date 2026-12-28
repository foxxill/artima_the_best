import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { OnboardingChecklist } from './onboarding-checklist.entity.js';
import type { OnboardingStep } from './onboarding-checklist.js';

/** Онбординг-чек-лист бренда (этап 3.2): создаётся при одобрении заявки. */
export abstract class OnboardingChecklistRepository {
  abstract findByShop(shopId: string): Promise<OnboardingChecklist | null>;

  /**
   * Создаёт чек-лист, если его ещё нет: повторное одобрение (после приостановки)
   * не сбрасывает прогресс. Возвращает существующий или новый.
   */
  abstract createIfMissing(
    shopId: string,
    steps: readonly OnboardingStep[],
    tx?: DbTransaction,
  ): Promise<OnboardingChecklist>;
}

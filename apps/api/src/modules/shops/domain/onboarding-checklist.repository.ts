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

  /** Пересчитанные статусы шагов (этап 3.3): прогресс виден и в Brand 360. */
  abstract updateSteps(
    shopId: string,
    steps: readonly OnboardingStep[],
    tx?: DbTransaction,
  ): Promise<OnboardingChecklist>;

  /** Отметка отправки на go-live review (`STF-06`); повтор не переписывает дату. */
  abstract markGoLive(
    shopId: string,
    requestedAt: Date,
    tx?: DbTransaction,
  ): Promise<OnboardingChecklist>;
}

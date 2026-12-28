import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { QualityIssue } from './listing-quality.js';
import type { ProductReviewState } from './product.entity.js';

/**
 * Ручная модерация листинга (этап 2.3 программы, `TS-03`, `ADM-06/07`): правило очереди,
 * машина состояний проверки и проверка причин по словарю. Домен не знает Nest и БД:
 * словарь причин и параметры правила приходят извне.
 */

/**
 * Мягкий гейт публикации (этап 2.3, карта §5.2): `NONE` и `AUTO_REVIEW` публикуются как
 * раньше, товар в очереди ждёт решения (`412 MODERATION_REQUIRED`), а возвращённый на
 * исправление — сначала правится (`422 QUALITY_CHANGES_REQUIRED`).
 */
export function assertPublishAllowed(
  reviewState: ProductReviewState,
  issues: readonly QualityIssue[],
): void {
  if (reviewState === 'PENDING' || reviewState === 'IN_REVIEW') {
    throw DomainError.precondition(
      'MODERATION_REQUIRED',
      'Товар ждёт решения модератора — публикация откроется после одобрения',
      { reviewState },
    );
  }
  if (reviewState === 'CHANGES_REQUESTED') {
    throw DomainError.validation(
      'QUALITY_CHANGES_REQUIRED',
      'Исправьте замечания модерации перед публикацией',
      { issues },
    );
  }
}

/** Область решения в `ProductModerationEvent.scope`: сейчас только листинг. */
export const MODERATION_SCOPE = 'PRODUCT';
/** Версия политики модерации на момент решения. */
export const POLICY_VERSION = 'v1';

/** Действия очереди модерации: совпадают с `ProductModerationEvent.action`. */
export type ModerationAction = 'TAKE' | 'APPROVE' | 'REQUEST_CHANGES' | 'HIDE' | 'ESCALATE';

/** Причины по полям карточки: поле → коды словаря `ModerationReason`. */
export type ModerationFieldReasons = Readonly<Record<string, readonly string[]>>;

/**
 * Риск листинга (`AI-A02`, заглушка-эвристика): `HIGH` — риск-категория, `NEW_SHOP` —
 * первые товары бренда, `LOW` — ручная проверка не требуется.
 */
export type ModerationRisk = 'HIGH' | 'NEW_SHOP' | 'LOW';

/** Вес риска для сортировки очереди: чем больше, тем раньше товар. */
export const MODERATION_RISK_WEIGHT: Readonly<Record<ModerationRisk, number>> = {
  HIGH: 2,
  NEW_SHOP: 1,
  LOW: 0,
};

export interface ManualReviewInput {
  /** Сколько товаров бренда уже проходили проверку (итог, отличный от `NONE`). */
  readonly reviewedCount: number;
  /** Путь категории товара: `/ukrasheniya/sergi/`. */
  readonly categoryPath: string;
  /** Слаги риск-категорий из конфига (`MODERATION_RISK_CATEGORY_SLUGS`). */
  readonly riskSlugs: readonly string[];
  /** Сколько первых товаров бренда идут через ручную проверку. */
  readonly newShopLimit: number;
}

/** Риск листинга: категория важнее, «новый бренд» — следующий по приоритету. */
export function moderationRisk(input: ManualReviewInput): ModerationRisk {
  if (isRiskCategory(input.categoryPath, input.riskSlugs)) {
    return 'HIGH';
  }
  if (input.reviewedCount < input.newShopLimit) {
    return 'NEW_SHOP';
  }
  return 'LOW';
}

/** Нужна ли ручная модерация: любая ветка риска, кроме `LOW`. */
export function requiresManualReview(input: ManualReviewInput): boolean {
  return moderationRisk(input) !== 'LOW';
}

/** Слаг из списка риска в пути категории: `/ukrasheniya/sergi/` → `ukrasheniya`. */
export function isRiskCategory(categoryPath: string, riskSlugs: readonly string[]): boolean {
  const segments = categoryPath
    .split('/')
    .map((segment) => segment.trim().toLowerCase())
    .filter((segment) => segment.length > 0);
  return segments.some((segment) => riskSlugs.includes(segment));
}

/**
 * Новое состояние проверки после решения модератора. `null` — состояние не меняется
 * (`ESCALATE` только пишет событие). Недопустимый переход — `412 INVALID_STATUS_TRANSITION`.
 */
export function nextReviewState(
  current: ProductReviewState,
  action: ModerationAction,
): ProductReviewState | null {
  if (action === 'TAKE') {
    requireState(current, action, ['PENDING']);
    return 'IN_REVIEW';
  }
  if (action === 'APPROVE') {
    requireState(current, action, ['PENDING', 'IN_REVIEW']);
    return 'AUTO_REVIEW';
  }
  if (action === 'REQUEST_CHANGES') {
    requireState(current, action, ['PENDING', 'IN_REVIEW']);
    return 'CHANGES_REQUESTED';
  }
  if (action === 'HIDE') {
    // Скрытие товара из очереди — тоже решение: бренд должен исправить карточку.
    return current === 'PENDING' || current === 'IN_REVIEW' ? 'CHANGES_REQUESTED' : null;
  }
  // `ESCALATE`: товар остаётся в работе, эскалация видна по событию.
  requireState(current, action, ['PENDING', 'IN_REVIEW']);
  return null;
}

function requireState(
  current: ProductReviewState,
  action: ModerationAction,
  allowed: readonly ProductReviewState[],
): void {
  if (allowed.includes(current)) {
    return;
  }
  throw DomainError.precondition(
    'INVALID_STATUS_TRANSITION',
    `Нельзя выполнить ${action} для товара в состоянии ${current}`,
    { action, state: current },
  );
}

/** Срок решения модератора: сейчас плюс окно из конфига. */
export function reviewDeadline(now: Date, hours: number): Date {
  return new Date(now.getTime() + hours * 60 * 60 * 1000);
}

export interface ModerationDecisionInput {
  readonly decisionCode: string | null;
  readonly fieldReasons: ModerationFieldReasons;
}

/**
 * Причины решения — только из словаря. Для `REQUEST_CHANGES` и `HIDE` причина обязательна
 * (`422 MODERATION_REASON_REQUIRED`), неизвестный код — `422 MODERATION_REASON_UNKNOWN`.
 */
export function assertDecisionReasons(
  action: ModerationAction,
  input: ModerationDecisionInput,
  dictionary: readonly string[],
): void {
  const code = input.decisionCode?.trim();
  const hasFieldReasons = Object.values(input.fieldReasons).some((codes) => codes.length > 0);
  const needsReason = action === 'REQUEST_CHANGES' || action === 'HIDE';

  if (needsReason && (!code || code.length === 0) && !hasFieldReasons) {
    throw DomainError.validation(
      'MODERATION_REASON_REQUIRED',
      'Укажите причину решения из словаря',
      { action },
    );
  }

  const known = new Set(dictionary);
  if (code && code.length > 0 && !known.has(code)) {
    throw DomainError.validation(
      'MODERATION_REASON_UNKNOWN',
      `Причина «${code}» не из словаря`,
      { code },
    );
  }

  for (const [field, codes] of Object.entries(input.fieldReasons)) {
    if (field.trim().length === 0) {
      throw DomainError.validation('MODERATION_REASON_UNKNOWN', 'Поле причины не указано', {
        field,
      });
    }
    for (const reasonCode of codes) {
      if (!known.has(reasonCode)) {
        throw DomainError.validation(
          'MODERATION_REASON_UNKNOWN',
          `Причина «${reasonCode}» не из словаря`,
          { field, code: reasonCode },
        );
      }
    }
  }
}

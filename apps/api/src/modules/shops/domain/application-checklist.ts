import { DomainError } from '../../../shared/kernel/errors/domain-error.js';

/**
 * Критерии оценки заявки (этап 3.2, PRODUCT_MAP §4.1, `ADM-03`): восемь пунктов
 * чек-листа куратора. Качество визуального материала — не блокирующее: оно
 * компенсируется помощью бренду, остальные критерии блокируют одобрение.
 */
export const APPLICATION_CHECKLIST_CRITERIA = [
  { code: 'identity', label: 'Идентичность и контакты', blocking: true },
  { code: 'authorship', label: 'Авторство и происхождение', blocking: true },
  { code: 'imageRights', label: 'Права на изображения', blocking: true },
  { code: 'quality', label: 'Качество исполнения по фото', blocking: true },
  { code: 'assortment', label: 'Целостность ассортимента', blocking: true },
  { code: 'categories', label: 'Соответствие категориям', blocking: true },
  { code: 'fulfillment', label: 'Способность исполнять заказы', blocking: true },
  { code: 'visualQuality', label: 'Качество визуального материала', blocking: false },
] as const;

export type ApplicationChecklistCriterion = (typeof APPLICATION_CHECKLIST_CRITERIA)[number]['code'];

/** Итог по критерию: `PASS` — соответствует, `FAIL` — нет. */
export const CHECKLIST_RESULTS = ['PASS', 'FAIL'] as const;

export type ChecklistResult = (typeof CHECKLIST_RESULTS)[number];

export type ApplicationChecklist = Readonly<Record<ApplicationChecklistCriterion, ChecklistResult>>;

/** Критерии, провал которых запрещает одобрение заявки. */
export const BLOCKING_CHECKLIST_CRITERIA: readonly ApplicationChecklistCriterion[] =
  APPLICATION_CHECKLIST_CRITERIA.filter((criterion) => criterion.blocking).map(
    (criterion) => criterion.code,
  );

/**
 * Чек-лист обязателен целиком: каждый критерий отмечен `PASS` или `FAIL`.
 * Незаполненные критерии — `422 CHECKLIST_INCOMPLETE` со списком `details.missing`.
 */
export function assertChecklistComplete(
  checklist: Readonly<Record<string, unknown>> | null | undefined,
): ApplicationChecklist {
  const missing = APPLICATION_CHECKLIST_CRITERIA.filter(
    (criterion) => !isChecklistResult(checklist?.[criterion.code]),
  ).map((criterion) => criterion.code);
  if (missing.length > 0) {
    throw DomainError.validation('CHECKLIST_INCOMPLETE', 'Заполните чек-лист критериев', {
      missing,
    });
  }
  return checklist as ApplicationChecklist;
}

/** Одобрение при проваленном блокирующем критерии — `422 CHECKLIST_BLOCKED`. */
export function assertChecklistAllowsApprove(checklist: ApplicationChecklist): void {
  const failed = BLOCKING_CHECKLIST_CRITERIA.filter((code) => checklist[code] === 'FAIL');
  if (failed.length > 0) {
    throw DomainError.validation(
      'CHECKLIST_BLOCKED',
      'Одобрение невозможно: есть проваленные критерии',
      { criteria: failed },
    );
  }
}

/** Чек-лист из JSON события: неполный или чужой формы — `null`. */
export function parseChecklist(value: unknown): ApplicationChecklist | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const complete = APPLICATION_CHECKLIST_CRITERIA.every((criterion) =>
    isChecklistResult(record[criterion.code]),
  );
  return complete ? (record as ApplicationChecklist) : null;
}

function isChecklistResult(value: unknown): value is ChecklistResult {
  return typeof value === 'string' && (CHECKLIST_RESULTS as readonly string[]).includes(value);
}

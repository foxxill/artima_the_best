import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { ApplicationStage } from './application.entity.js';
import type { ShopStatus } from './shop.entity.js';

/**
 * Действия машины заявки (этап 3.1, PRODUCT_MAP §5.1):
 * `DRAFT → SUBMITTED → IN_REVIEW ↔ CHANGES_REQUESTED → APPROVED | REJECTED | WAITLISTED | WITHDRAWN`.
 * `SUBMIT`/`RESUBMIT`/`WITHDRAW` делает заявитель, `TAKE` и решения — куратор.
 */
export type ApplicationAction =
  | 'SUBMIT'
  | 'RESUBMIT'
  | 'WITHDRAW'
  | 'TAKE'
  | 'REQUEST_CHANGES'
  | 'APPROVE'
  | 'REJECT'
  | 'WAITLIST';

interface ApplicationTransition {
  readonly from: readonly ApplicationStage[];
  readonly to: ApplicationStage;
}

const TRANSITIONS: Readonly<Record<ApplicationAction, ApplicationTransition>> = {
  SUBMIT: { from: ['DRAFT'], to: 'SUBMITTED' },
  RESUBMIT: { from: ['CHANGES_REQUESTED'], to: 'IN_REVIEW' },
  WITHDRAW: { from: ['SUBMITTED', 'IN_REVIEW', 'CHANGES_REQUESTED'], to: 'WITHDRAWN' },
  TAKE: { from: ['SUBMITTED'], to: 'IN_REVIEW' },
  REQUEST_CHANGES: { from: ['SUBMITTED', 'IN_REVIEW'], to: 'CHANGES_REQUESTED' },
  APPROVE: { from: ['SUBMITTED', 'IN_REVIEW'], to: 'APPROVED' },
  REJECT: { from: ['SUBMITTED', 'IN_REVIEW'], to: 'REJECTED' },
  WAITLIST: { from: ['SUBMITTED', 'IN_REVIEW'], to: 'WAITLISTED' },
};

/** Решения куратора по заявке: двигают стадию заявки и статус бренда (этап 3.1). */
export const APPLICATION_DECISION_ACTIONS = [
  'APPROVE',
  'REQUEST_CHANGES',
  'REJECT',
  'WAITLIST',
] as const;

export type ApplicationDecisionAction = (typeof APPLICATION_DECISION_ACTIONS)[number];

/** Заголовки решения для письма и очереди (этап 3.2). */
export const APPLICATION_DECISION_TITLES: Readonly<Record<ApplicationDecisionAction, string>> = {
  APPROVE: 'Заявка одобрена',
  REQUEST_CHANGES: 'Нужны уточнения по заявке',
  REJECT: 'Заявка отклонена',
  WAITLIST: 'Бренд в листе ожидания',
};

/** Активные стадии: вторая активная заявка запрещена частичным уникальным индексом. */
export const ACTIVE_APPLICATION_STAGES: readonly ApplicationStage[] = [
  'DRAFT',
  'SUBMITTED',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
];

/** Стадии, в которых заявитель может писать куратору. */
export const MESSAGE_ALLOWED_STAGES: readonly ApplicationStage[] = [
  'SUBMITTED',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
];

/** Срок повторной подачи после отказа по умолчанию (PRODUCT_MAP §4.1). */
export const DEFAULT_REAPPLY_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

export function isActiveStage(stage: ApplicationStage): boolean {
  return ACTIVE_APPLICATION_STAGES.includes(stage);
}

export function nextApplicationStage(
  current: ApplicationStage,
  action: ApplicationAction,
): ApplicationStage {
  const transition = TRANSITIONS[action];
  if (!transition.from.includes(current)) {
    throw DomainError.precondition(
      'INVALID_STATUS_TRANSITION',
      `Нельзя выполнить ${action} для стадии ${current}`,
      { from: current, action },
    );
  }
  return transition.to;
}

/** `reapplyAfter` = дата решения + срок (по умолчанию 90 дней). */
export function computeReapplyAfter(decisionAt: Date, days: number = DEFAULT_REAPPLY_DAYS): Date {
  return new Date(decisionAt.getTime() + days * DAY_MS);
}

/** Повторная подача после отказа: раньше срока — `409 REAPPLY_TOO_EARLY`. */
export function assertCanReapply(reapplyAfter: Date | null, now: Date): void {
  if (reapplyAfter && now.getTime() < reapplyAfter.getTime()) {
    throw DomainError.conflict('REAPPLY_TOO_EARLY', 'Повторная подача станет доступна позже', {
      reapplyAfter: reapplyAfter.toISOString(),
    });
  }
}

/** Статус бренда, соответствующий стадии заявки: `Shop.status` — зеркало жизненного цикла. */
export function shopStatusForStage(stage: ApplicationStage): ShopStatus {
  switch (stage) {
    case 'DRAFT':
    case 'WITHDRAWN':
      return 'DRAFT';
    case 'SUBMITTED':
    case 'IN_REVIEW':
      return 'PENDING_REVIEW';
    case 'CHANGES_REQUESTED':
      return 'CHANGES_REQUESTED';
    case 'APPROVED':
      return 'ACTIVE';
    case 'REJECTED':
      return 'REJECTED';
    case 'WAITLISTED':
      return 'WAITLISTED';
  }
}

import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import type { ShopStatus } from './shop.entity.js';

/** Действия допуска бренда: `SUBMIT`/`WITHDRAW` делает сам бренд, остальные — модератор. */
export type ShopModerationAction =
  | 'SUBMIT'
  | 'WITHDRAW'
  | 'APPROVE'
  | 'REQUEST_CHANGES'
  | 'REJECT'
  | 'WAITLIST'
  | 'SUSPEND'
  | 'REINSTATE'
  | 'RECHECK';

interface ShopTransition {
  readonly from: readonly ShopStatus[];
  readonly to: ShopStatus;
}

/** Матрица переходов из плана «Демо v1» (этап 3.2) + лист ожидания и отзыв заявки (этап 3.1). */
const TRANSITIONS: Readonly<Record<ShopModerationAction, ShopTransition>> = {
  SUBMIT: { from: ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'], to: 'PENDING_REVIEW' },
  WITHDRAW: { from: ['PENDING_REVIEW', 'CHANGES_REQUESTED'], to: 'DRAFT' },
  APPROVE: { from: ['PENDING_REVIEW'], to: 'ACTIVE' },
  REQUEST_CHANGES: { from: ['PENDING_REVIEW'], to: 'CHANGES_REQUESTED' },
  REJECT: { from: ['PENDING_REVIEW'], to: 'REJECTED' },
  WAITLIST: { from: ['PENDING_REVIEW'], to: 'WAITLISTED' },
  SUSPEND: { from: ['ACTIVE', 'ON_VACATION', 'RESTRICTED'], to: 'SUSPENDED' },
  REINSTATE: { from: ['SUSPENDED'], to: 'ACTIVE' },
  RECHECK: { from: ['ACTIVE', 'SUSPENDED', 'ON_VACATION', 'RESTRICTED'], to: 'PENDING_REVIEW' },
};

/** Действия, при которых бренд должен увидеть публичное сообщение модератора. */
const PUBLIC_MESSAGE_ACTIONS: readonly ShopModerationAction[] = [
  'REQUEST_CHANGES',
  'REJECT',
  'WAITLIST',
  'SUSPEND',
  'RECHECK',
];

export function nextShopStatus(current: ShopStatus, action: ShopModerationAction): ShopStatus {
  const transition = TRANSITIONS[action];
  if (!transition.from.includes(current)) {
    throw DomainError.precondition(
      'INVALID_STATUS_TRANSITION',
      `Нельзя выполнить ${action} для статуса ${current}`,
      { from: current, action },
    );
  }
  return transition.to;
}

export interface ModerationNotes {
  readonly internalReason?: string | null;
  readonly publicMessage?: string | null;
  /** Код причины из словаря `ApplicationReason` (этап 3.2): заменяет свободный текст. */
  readonly reasonCode?: string | null;
}

/**
 * Проверяет обязательность пояснений модератора: внутренняя причина (текст или код
 * из словаря) нужна для любого решения, кроме одобрения, а публичное сообщение —
 * для отказов и приостановки.
 */
export function assertModerationNotes(action: ShopModerationAction, notes: ModerationNotes): void {
  if (action !== 'APPROVE' && !hasText(notes.internalReason) && !hasText(notes.reasonCode)) {
    throw DomainError.validation(
      'MODERATION_REASON_REQUIRED',
      'Укажите внутреннюю причину решения',
      { action },
    );
  }
  if (PUBLIC_MESSAGE_ACTIONS.includes(action) && !hasText(notes.publicMessage)) {
    throw DomainError.validation(
      'MODERATION_MESSAGE_REQUIRED',
      'Укажите сообщение для бренда',
      { action },
    );
  }
}

function hasText(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

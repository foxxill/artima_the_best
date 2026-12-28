import { DomainError } from '../../../shared/kernel/errors/domain-error.js';

/** Объект метки «Выбор редакции» (`CAT-08`, этап 4.5): товар или бренд. */
export type EditorialSelectionTarget = 'PRODUCT' | 'BRAND';

/** Статус метки: активная, снята по сроку (`D-17`) или отозвана редактором. */
export type EditorialSelectionStatus = 'ACTIVE' | 'EXPIRED' | 'REVOKED';

/** Срок метки по умолчанию — 60 дней (`D-17`, гипотеза до решения владельца продукта). */
export const DEFAULT_SELECTION_TTL_DAYS = 60;

/** Максимальный срок метки — год: дальше ротация теряет смысл (`§7.1`). */
export const MAX_SELECTION_TTL_DAYS = 365;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Метка «Выбор редакции» (`CAT-08`, `ADM-26`, §7.3): ставится только из админки, имеет
 * срок, ведёт на подборку и не влияет на органическое ранжирование. Метка не продаётся:
 * платного источника у неё нет — только решение редакции.
 */
export interface EditorialSelection {
  readonly id: string;
  readonly targetType: EditorialSelectionTarget;
  readonly targetId: string;
  readonly collectionId: string | null;
  readonly status: EditorialSelectionStatus;
  readonly expiresAt: Date;
  readonly createdByUserId: string;
  readonly revokedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CreateSelectionData {
  readonly targetType: EditorialSelectionTarget;
  readonly targetId: string;
  readonly collectionId: string | null;
  readonly expiresAt: Date;
  readonly createdByUserId: string;
}

/** `undefined` — не менять; `null` — снять ссылку на подборку. */
export interface UpdateSelectionData {
  readonly expiresAt?: Date;
  readonly collectionId?: string | null;
}

/** Срок метки: явный `expiresAt` или `now + ttlDays` (`D-17`). */
export function resolveSelectionExpiry(
  expiresAt: Date | undefined,
  now: Date,
  ttlDays: number,
): Date {
  if (expiresAt) {
    return expiresAt;
  }
  return new Date(now.getTime() + ttlDays * DAY_MS);
}

/**
 * Активна ли метка: статус `ACTIVE` и срок не истёк. Воркер снимает просроченные
 * (`D-17`), но между истечением срока и тиком метка уже не показывается.
 */
export function isSelectionActive(selection: EditorialSelection, now: Date): boolean {
  return selection.status === 'ACTIVE' && selection.expiresAt.getTime() > now.getTime();
}

/** Отзыв метки: повторный отзыв или отзыв истёкшей — `412 INVALID_STATUS_TRANSITION`. */
export function assertSelectionRevocable(selection: EditorialSelection): void {
  if (selection.status !== 'ACTIVE') {
    throw DomainError.precondition('INVALID_STATUS_TRANSITION', 'Метка уже не активна', {
      status: selection.status,
    });
  }
}

/** Просрочена ли активная метка: её снимает воркер (`D-17`). */
export function isSelectionDue(selection: EditorialSelection, now: Date): boolean {
  return selection.status === 'ACTIVE' && selection.expiresAt.getTime() <= now.getTime();
}

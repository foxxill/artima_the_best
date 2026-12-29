import { DomainError } from '../../../shared/kernel/errors/domain-error.js';

/** Место витрины (`ADM-27`, этап 4.6): главная или страница категории. */
export type StorefrontPlace = 'HOME' | 'CATEGORY';

/** Источник слота: редакция, продвижение (`D-14` — не создаётся) или авто-фолбэк. */
export type StorefrontSlotSource = 'EDITORIAL' | 'PROMO' | 'AUTO';

/** Объект слота: подборка, товар, бренд или категория. */
export type StorefrontSlotTarget = 'COLLECTION' | 'PRODUCT' | 'BRAND' | 'CATEGORY';

/** Сколько слотов можно поставить в одно место: дальше витрина превращается в ленту. */
export const MAX_STOREFRONT_SLOTS = 12;

/** Длина заголовка слота: совпадает с CHECK `StorefrontSlot_title_chk`. */
export const MAX_SLOT_TITLE_LENGTH = 120;

/** Слот витрины (`PUB-01`, `ADM-27`, этап 4.6): место, источник, объект, период и порядок. */
export interface StorefrontSlot {
  readonly id: string;
  readonly place: StorefrontPlace;
  /** Слаг раздела для места `CATEGORY`; для `HOME` — `null`. */
  readonly categorySlug: string | null;
  readonly position: number;
  readonly source: StorefrontSlotSource;
  readonly targetType: StorefrontSlotTarget;
  /** Межмодульная ссылка без FK: id подборки/товара/бренда или слаг категории. */
  readonly targetId: string;
  /** Заголовок блока на витрине; `null` — заголовок по умолчанию. */
  readonly title: string | null;
  readonly startsAt: Date | null;
  readonly endsAt: Date | null;
  readonly createdByUserId: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Слот, который сохраняет админка: порядок задаёт индекс массива. */
export interface StorefrontSlotInput {
  readonly source: StorefrontSlotSource;
  readonly targetType: StorefrontSlotTarget;
  readonly targetId: string;
  readonly title: string | null;
  readonly startsAt: Date | null;
  readonly endsAt: Date | null;
}

/** Запись слота в БД: место, позиция и автор добавляются сервисом. */
export interface CreateStorefrontSlotData extends StorefrontSlotInput {
  readonly place: StorefrontPlace;
  readonly categorySlug: string | null;
  readonly position: number;
  readonly createdByUserId: string;
}

/**
 * Источник слота: `EDITORIAL` — единственный допустимый. `PROMO` не создаётся до решения
 * `D-14` (коммерческие размещения вне программы), `AUTO` — вычисляемый фолбэк, а не запись.
 */
export function assertSlotSourceAllowed(source: StorefrontSlotSource): void {
  if (source !== 'EDITORIAL') {
    throw DomainError.validation('SLOT_SOURCE_INVALID', 'Источник слота недопустим', { source });
  }
}

/** Активен ли слот по периоду: `startsAt` включительно, `endsAt` не включительно. */
export function isSlotActive(
  slot: Pick<StorefrontSlot, 'startsAt' | 'endsAt'>,
  now: Date,
): boolean {
  if (slot.startsAt && slot.startsAt.getTime() > now.getTime()) {
    return false;
  }
  if (slot.endsAt && slot.endsAt.getTime() <= now.getTime()) {
    return false;
  }
  return true;
}

/** Период слота: `endsAt` позже `startsAt` (как CHECK `StorefrontSlot_period_chk`). */
export function assertSlotPeriod(startsAt: Date | null, endsAt: Date | null): void {
  if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime()) {
    throw DomainError.validation(
      'VALIDATION_ERROR',
      'Окончание периода должно быть позже начала',
    );
  }
}

/**
 * Нормализация списка слотов перед сохранением: источник, период, лимит и пустые объекты.
 * Порядок массива = порядок блоков на витрине (`position` = индекс).
 */
export function normalizeSlotInputs(
  inputs: readonly StorefrontSlotInput[],
): StorefrontSlotInput[] {
  if (inputs.length > MAX_STOREFRONT_SLOTS) {
    throw DomainError.validation(
      'VALIDATION_ERROR',
      `В месте не больше ${MAX_STOREFRONT_SLOTS} слотов`,
      { limit: MAX_STOREFRONT_SLOTS },
    );
  }
  return inputs.map((input) => {
    assertSlotSourceAllowed(input.source);
    assertSlotPeriod(input.startsAt, input.endsAt);
    const targetId = input.targetId.trim();
    if (targetId.length === 0) {
      throw DomainError.validation('VALIDATION_ERROR', 'Объект слота не указан');
    }
    const title = input.title?.trim() ?? '';
    return {
      source: input.source,
      targetType: input.targetType,
      targetId,
      title: title.length > 0 ? title : null,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
    };
  });
}

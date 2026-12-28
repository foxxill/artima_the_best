import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  VACATION_MODES,
  shiftDateOverVacation,
  vacationExtraDays,
  vacationPhase,
  type VacationWindow,
} from '../../../shared/kernel/schedule/vacation.js';
import type { Shop, ShopStatus, VacationMode } from './shop.entity.js';

/** Предел сообщения покупателям: то же значение проверяет CHECK в миграции. */
export const VACATION_MESSAGE_MAX_LENGTH = 300;

/**
 * Статусы, при которых витрина бренда открыта (`PRODUCT_MAP §5.1`): активен, в отпуске
 * (витрина остаётся, `BRD-13`) и ограничен (санкция без остановки продаж, этап 10.2).
 */
export const STOREFRONT_STATUSES: readonly ShopStatus[] = ['ACTIVE', 'ON_VACATION', 'RESTRICTED'];

/** Статусы, из которых бренд может уйти в отпуск или запросить закрытие. */
export const LIFECYCLE_STATUSES: readonly ShopStatus[] = ['ACTIVE', 'ON_VACATION'];

/** Публичный статус отпуска (`BRD-13`): его видит витрина, карточка товара и кабинет. */
export interface ShopVacationView {
  readonly state: 'SCHEDULED' | 'ACTIVE';
  readonly from: Date;
  readonly to: Date;
  readonly mode: VacationMode;
  readonly message: string | null;
  /** Покупка скрыта: активный отпуск в режиме `HIDE_BUY`. */
  readonly hidesBuy: boolean;
}

/** Вход включения отпуска (`POST /api/studio/vacation`): окно, режим и сообщение. */
export interface VacationPlan {
  readonly from: Date;
  readonly to: Date;
  readonly mode: VacationMode;
  readonly message: string | null;
}

/** Причина, по которой бренд не принимает новые заказы; `null` — принимает. */
export type PurchaseBlock = 'SHOP_ON_VACATION' | 'SHOP_CLOSING';

export function isShopStorefrontVisible(
  shop: Pick<Shop, 'status' | 'isHidden'> | null | undefined,
): boolean {
  return Boolean(shop && !shop.isHidden && STOREFRONT_STATUSES.includes(shop.status));
}

/** Окно отпуска бренда: `null`, если отпуск не задан. */
export function shopVacationWindow(
  shop: Pick<Shop, 'vacationFrom' | 'vacationTo' | 'vacationMode'>,
): VacationWindow | null {
  const { vacationFrom, vacationTo, vacationMode } = shop;
  if (!vacationFrom || !vacationTo || !vacationMode) {
    return null;
  }
  return { from: vacationFrom, to: vacationTo, mode: vacationMode };
}

/**
 * Статус отпуска на момент `now`: запланированный (`SCHEDULED`) или идущий (`ACTIVE`).
 * Закончившийся отпуск не описывается — бренд снова работает по обычным правилам.
 */
export function describeShopVacation(
  shop: Pick<Shop, 'vacationFrom' | 'vacationTo' | 'vacationMode' | 'vacationMessage'>,
  now: Date = new Date(),
): ShopVacationView | null {
  const window = shopVacationWindow(shop);
  const phase = vacationPhase(window, now);
  if (!window || (phase !== 'SCHEDULED' && phase !== 'ACTIVE')) {
    return null;
  }
  return {
    state: phase,
    from: window.from,
    to: window.to,
    mode: window.mode,
    message: shop.vacationMessage?.trim() ? shop.vacationMessage : null,
    hidesBuy: phase === 'ACTIVE' && window.mode === 'HIDE_BUY',
  };
}
/** Валидация окна отпуска: даты в будущем и по порядку, режим из справочника. */
export function assertVacationPlan(plan: VacationPlan, now: Date = new Date()): void {
  if (!VACATION_MODES.includes(plan.mode)) {
    throw DomainError.validation('VACATION_INVALID', 'Неизвестный режим отпуска', {
      mode: plan.mode,
    });
  }
  if (Number.isNaN(plan.from.getTime()) || Number.isNaN(plan.to.getTime())) {
    throw DomainError.validation('VACATION_INVALID', 'Укажите корректные даты отпуска');
  }
  if (plan.to.getTime() <= plan.from.getTime()) {
    throw DomainError.validation('VACATION_INVALID', 'Отпуск должен заканчиваться позже начала', {
      from: plan.from,
      to: plan.to,
    });
  }
  if (plan.to.getTime() <= now.getTime()) {
    throw DomainError.validation(
      'VACATION_INVALID',
      'Дата окончания отпуска должна быть в будущем',
      { to: plan.to },
    );
  }
  if (plan.message !== null && plan.message.length > VACATION_MESSAGE_MAX_LENGTH) {
    throw DomainError.validation(
      'VACATION_INVALID',
      `Сообщение покупателям: не больше ${VACATION_MESSAGE_MAX_LENGTH} символов`,
    );
  }
}

/** Отпуск и закрытие доступны только работающему бренду (`ACTIVE`/`ON_VACATION`). */
export function assertLifecycleAllowed(shop: Pick<Shop, 'status'>, action: string): void {
  if (!LIFECYCLE_STATUSES.includes(shop.status)) {
    throw DomainError.precondition(
      'INVALID_STATUS_TRANSITION',
      `Нельзя выполнить ${action} для статуса ${shop.status}`,
      { from: shop.status, action },
    );
  }
}

/** Статус после включения отпуска: начавшийся отпуск переводит бренд в `ON_VACATION`. */
export function vacationStatusFor(
  plan: Pick<VacationPlan, 'from'>,
  now: Date = new Date(),
): ShopStatus {
  return plan.from.getTime() <= now.getTime() ? 'ON_VACATION' : 'ACTIVE';
}

/** Что мешает покупке сейчас: отпуск `HIDE_BUY` или запрошенное закрытие. */
export function vacationPurchaseBlock(
  shop: Pick<Shop, 'vacationFrom' | 'vacationTo' | 'vacationMode' | 'closeRequestedAt'>,
  now: Date = new Date(),
): PurchaseBlock | null {
  if (shop.closeRequestedAt !== null) {
    return 'SHOP_CLOSING';
  }
  const window = shopVacationWindow(shop);
  return vacationPhase(window, now) === 'ACTIVE' && window?.mode === 'HIDE_BUY'
    ? 'SHOP_ON_VACATION'
    : null;
}

/** Принимает ли бренд новые заказы: витрина открыта и нет блокирующего отпуска/закрытия. */
export function shopAcceptsOrders(
  shop: Pick<
    Shop,
    'status' | 'isHidden' | 'vacationFrom' | 'vacationTo' | 'vacationMode' | 'closeRequestedAt'
  >,
  now: Date = new Date(),
): boolean {
  return isShopStorefrontVisible(shop) && vacationPurchaseBlock(shop, now) === null;
}

/**
 * Проверка покупки: отпуск `HIDE_BUY` — `409 SHOP_ON_VACATION`, запрос закрытия —
 * `409 SHOP_CLOSING`. Вызывается корзиной и checkout до резерва остатка.
 */
export function assertShopAcceptsOrders(
  shop: Pick<
    Shop,
    | 'id'
    | 'vacationFrom'
    | 'vacationTo'
    | 'vacationMode'
    | 'vacationMessage'
    | 'closeRequestedAt'
  >,
  now: Date = new Date(),
): void {
  const block = vacationPurchaseBlock(shop, now);
  if (!block) {
    return;
  }
  if (block === 'SHOP_ON_VACATION') {
    const window = shopVacationWindow(shop);
    throw DomainError.conflict('SHOP_ON_VACATION', 'Бренд в отпуске и временно не принимает заказы', {
      shopId: shop.id,
      vacationFrom: window?.from ?? null,
      vacationTo: window?.to ?? null,
      message: shop.vacationMessage,
    });
  }
  throw DomainError.conflict('SHOP_CLOSING', 'Бренд закрывается и не принимает новые заказы', {
    shopId: shop.id,
  });
}

/** Расчётная дата отправки с учётом отпуска бренда (`PDP-06`). */
export function shopShiftShipDate(
  shop: Pick<Shop, 'vacationFrom' | 'vacationTo' | 'vacationMode'>,
  date: Date,
  now: Date = new Date(),
): Date {
  return shiftDateOverVacation(date, shopVacationWindow(shop), now);
}

/** Сколько дней отпуска добавится к сроку изготовления позиции заказа. */
export function shopExtraLeadDays(
  shop: Pick<Shop, 'vacationFrom' | 'vacationTo' | 'vacationMode'>,
  base: Date,
  now: Date = new Date(),
): number {
  return vacationExtraDays(base, shopVacationWindow(shop), now);
}
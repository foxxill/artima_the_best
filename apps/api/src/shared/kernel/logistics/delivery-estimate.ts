/**
 * Порт логистики: расчётная дата доставки (`PDP-06`).
 *
 * До этапа 6.2 (модуль `logistics`) работает заглушка `ST-16`: обработка заказа
 * брендом и транзит — константы, без регионов, ФИАС и API перевозчиков. Окно
 * отпуска бренда сдвигает даты так же, как расчётная дата отправки (`BRD-13`).
 */
import {
  DAY_MS,
  shiftDateOverVacation,
  vacationPhase,
  type VacationWindow,
} from '../schedule/vacation.js';

/** Заглушка `ST-16`: время обработки заказа брендом, дней. */
export const STUB_HANDLING_DAYS = 1;
/** Заглушка `ST-16`: транзит до населённого пункта покупателя, дней (минимум). */
export const STUB_TRANSIT_DAYS_MIN = 3;
/** Заглушка `ST-16`: транзит до населённого пункта покупателя, дней (максимум). */
export const STUB_TRANSIT_DAYS_MAX = 7;

export interface DeliveryEstimateInput {
  readonly now: Date;
  /** Ранняя дата отправки: «сейчас» для наличия или минимум срока изготовления. */
  readonly shipFrom: Date;
  /** Поздняя дата отправки: максимум изготовления или дата предзаказа. */
  readonly shipTo: Date;
  readonly vacation?: VacationWindow | null;
}

/** Диапазон дат доставки: даты и число дней от `now`. */
export interface DeliveryEstimate {
  readonly minDate: Date;
  readonly maxDate: Date;
  readonly minDays: number;
  readonly maxDays: number;
}

/** Порт расчёта доставки: этап 6.2 заменит заглушку профилем доставки бренда. */
export abstract class DeliveryEstimator {
  abstract estimate(input: DeliveryEstimateInput): DeliveryEstimate;
}

/**
 * Заглушка `ST-16`: срок изготовления + обработка бренда + транзит.
 * Отпуск бренда сдвигает обе даты: в активном окне отправка начинается после
 * его окончания, запланированное окно удлиняет срок, который в него попадает.
 */
export class StubDeliveryEstimator extends DeliveryEstimator {
  estimate(input: DeliveryEstimateInput): DeliveryEstimate {
    const { now, vacation } = input;
    const from = shiftShipDate(input.shipFrom, vacation, now);
    const to = shiftShipDate(input.shipTo, vacation, now);
    const minDate = addDays(from, STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MIN);
    const maxDate = addDays(to, STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MAX);
    return {
      minDate,
      maxDate,
      minDays: daysBetween(now, minDate),
      maxDays: daysBetween(now, maxDate),
    };
  }
}

/**
 * Сдвиг даты отправки на отпуск. `shiftDateOverVacation` не двигает дату «сейчас»,
 * поэтому активное окно обрабатывается отдельно: бренд не работает прямо сейчас,
 * и отправка начнётся не раньше окончания отпуска.
 */
function shiftShipDate(
  date: Date,
  vacation: VacationWindow | null | undefined,
  now: Date,
): Date {
  if (!vacation) {
    return date;
  }
  if (vacationPhase(vacation, now) === 'ACTIVE' && date.getTime() <= now.getTime()) {
    return new Date(vacation.to.getTime());
  }
  return shiftDateOverVacation(date, vacation, now);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

function daysBetween(from: Date, to: Date): number {
  return Math.max(0, Math.ceil((to.getTime() - from.getTime()) / DAY_MS));
}

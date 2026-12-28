/**
 * Отпуск бренда: общие расчёты сроков (этап 3.6, `STF-59`, `BRD-13`).
 *
 * Живёт в kernel, потому что окно отпуска сдвигает сроки сразу в нескольких модулях:
 * `shops` (домен и статусы), `catalog` (расчётная дата отправки, `PDP-06`),
 * `orders` (срок изготовления в заказе и SLA принятия, `S-S03` п. 4).
 * Модуль `shops` не импортируется: иначе получился бы цикл `shops → catalog → shops`.
 */

/** Режим отпуска: скрыть покупку или принимать заказы с увеличенным сроком. */
export const VACATION_MODES = ['HIDE_BUY', 'EXTEND_LEAD_TIME'] as const;

export type VacationModeValue = (typeof VACATION_MODES)[number];

/** Окно отпуска бренда: `[from, to)` — начало включительно, окончание не включительно. */
export interface VacationWindow {
  readonly from: Date;
  readonly to: Date;
  readonly mode: VacationModeValue;
}

export type VacationPhase = 'NONE' | 'SCHEDULED' | 'ACTIVE' | 'ENDED';

export const DAY_MS = 24 * 60 * 60 * 1000;

/** SLA принятия нового заказа брендом: два рабочих дня (этап 7.1). */
export const ORDER_ACCEPT_SLA_DAYS = 2;

/** Фаза окна отпуска на момент `now`: до начала — `SCHEDULED`, внутри — `ACTIVE`. */
export function vacationPhase(
  window: VacationWindow | null | undefined,
  now: Date = new Date(),
): VacationPhase {
  if (!window) {
    return 'NONE';
  }
  if (now.getTime() < window.from.getTime()) {
    return 'SCHEDULED';
  }
  return now.getTime() < window.to.getTime() ? 'ACTIVE' : 'ENDED';
}

/** Отпуск идёт прямо сейчас: только в этой фазе ограничения покупки действуют. */
export function isVacationActive(
  window: VacationWindow | null | undefined,
  now: Date = new Date(),
): boolean {
  return vacationPhase(window, now) === 'ACTIVE';
}

/**
 * Сдвиг расчётной даты на отпуск: бренд не работает в окне, поэтому срок,
 * который не успевает до его начала, удлиняется на остаток окна. Дата, которая
 * укладывается до `from`, и дата после окончания окна не меняются.
 */
export function shiftDateOverVacation(
  date: Date,
  window: VacationWindow | null | undefined,
  now: Date = new Date(),
): Date {
  if (!window) {
    return date;
  }
  const anchor = Math.max(now.getTime(), window.from.getTime());
  const remaining = window.to.getTime() - anchor;
  if (remaining <= 0 || date.getTime() <= anchor) {
    return date;
  }
  return new Date(date.getTime() + remaining);
}

/**
 * Сколько дней отпуска добавится к сроку: длительность окна, если расчётная дата
 * попадает в него или позже него. Для `leadTimeDays` заказа и подписей витрины.
 */
export function vacationExtraDays(
  base: Date,
  window: VacationWindow | null | undefined,
  now: Date = new Date(),
): number {
  const shift = shiftDateOverVacation(base, window, now).getTime() - base.getTime();
  return shift <= 0 ? 0 : Math.ceil(shift / DAY_MS);
}

/**
 * SLA принятия заказа (этап 3.6, `S-S03` п. 4): если срок ответа бренда попадает
 * в отпуск, отсчёт начинается с даты окончания отпуска. Действует для любого
 * режима: в `HIDE_BUY` новых заказов и нет, в `EXTEND_LEAD_TIME` — они приходят
 * с увеличенным сроком.
 */
export function shiftAcceptanceDeadline(
  startedAt: Date,
  window: VacationWindow | null | undefined,
  slaDays: number = ORDER_ACCEPT_SLA_DAYS,
): Date {
  const deadline = startedAt.getTime() + slaDays * DAY_MS;
  if (!window) {
    return new Date(deadline);
  }
  const phase = vacationPhase(window, startedAt);
  if (phase === 'NONE' || phase === 'ENDED') {
    return new Date(deadline);
  }
  if (phase === 'ACTIVE' || deadline > window.from.getTime()) {
    return new Date(window.to.getTime() + slaDays * DAY_MS);
  }
  return new Date(deadline);
}
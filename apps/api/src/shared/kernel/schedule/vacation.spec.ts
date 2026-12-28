import { describe, expect, it } from 'vitest';
import {
  DAY_MS,
  ORDER_ACCEPT_SLA_DAYS,
  isVacationActive,
  shiftAcceptanceDeadline,
  shiftDateOverVacation,
  vacationExtraDays,
  vacationPhase,
  type VacationWindow,
} from './vacation.js';

const NOW = new Date('2026-06-01T00:00:00.000Z');

function days(base: Date, offset: number): Date {
  return new Date(base.getTime() + offset * DAY_MS);
}

describe('vacationPhase', () => {
  it('без окна — NONE', () => {
    expect(vacationPhase(null, NOW)).toBe('NONE');
    expect(vacationPhase(undefined, NOW)).toBe('NONE');
  });

  it('до начала — SCHEDULED, внутри — ACTIVE, после окончания — ENDED', () => {
    const window = windowAt(days(NOW, 5), days(NOW, 12));

    expect(vacationPhase(window, NOW)).toBe('SCHEDULED');
    expect(vacationPhase(window, days(NOW, 5))).toBe('ACTIVE');
    expect(vacationPhase(window, days(NOW, 11))).toBe('ACTIVE');
    expect(vacationPhase(window, days(NOW, 12))).toBe('ENDED');
  });

  it('isVacationActive истинно только внутри окна', () => {
    const window = windowAt(days(NOW, 1), days(NOW, 3));

    expect(isVacationActive(window, NOW)).toBe(false);
    expect(isVacationActive(window, days(NOW, 2))).toBe(true);
    expect(isVacationActive(window, days(NOW, 4))).toBe(false);
  });
});

describe('shiftDateOverVacation', () => {
  it('без окна дата не меняется', () => {
    expect(shiftDateOverVacation(days(NOW, 3), null, NOW)).toEqual(days(NOW, 3));
  });

  it('дата до начала отпуска не сдвигается', () => {
    const window = windowAt(days(NOW, 5), days(NOW, 12));
    expect(shiftDateOverVacation(days(NOW, 4), window, NOW)).toEqual(days(NOW, 4));
  });

  it('дата внутри будущего отпуска сдвигается на его длительность', () => {
    const window = windowAt(days(NOW, 5), days(NOW, 12));
    expect(shiftDateOverVacation(days(NOW, 7), window, NOW)).toEqual(days(NOW, 14));
  });

  it('дата после отпуска удлиняется на длительность окна', () => {
    const window = windowAt(days(NOW, 5), days(NOW, 12));
    expect(shiftDateOverVacation(days(NOW, 30), window, NOW)).toEqual(days(NOW, 37));
  });

  it('в активном отпуске срок сдвигается на остаток окна', () => {
    const window = windowAt(days(NOW, -2), days(NOW, 5));
    // Сейчас внутри отпуска, до конца 5 дней: срок 3 дня станет 8 днями.
    expect(shiftDateOverVacation(days(NOW, 3), window, NOW)).toEqual(days(NOW, 8));
  });

  it('закончившийся отпуск ничего не сдвигает', () => {
    const window = windowAt(days(NOW, -10), days(NOW, -1));
    expect(shiftDateOverVacation(days(NOW, 3), window, NOW)).toEqual(days(NOW, 3));
  });
});

describe('vacationExtraDays', () => {
  it('без влияния отпуска — 0 дней', () => {
    const window = windowAt(days(NOW, 5), days(NOW, 12));
    expect(vacationExtraDays(days(NOW, 4), window, NOW)).toBe(0);
  });

  it('срок внутри отпуска получает ceil длительности окна', () => {
    const window = windowAt(days(NOW, 2), new Date(days(NOW, 9).getTime() + 3 * 60 * 60 * 1000));
    expect(vacationExtraDays(days(NOW, 4), window, NOW)).toBe(8);
  });

  it('активный отпуск добавляет остаток окна', () => {
    const window = windowAt(days(NOW, -1), days(NOW, 4));
    expect(vacationExtraDays(days(NOW, 2), window, NOW)).toBe(4);
  });
});

describe('shiftAcceptanceDeadline', () => {
  const slaDays = ORDER_ACCEPT_SLA_DAYS;

  it('без окна — обычный SLA', () => {
    expect(shiftAcceptanceDeadline(NOW, null, slaDays)).toEqual(days(NOW, slaDays));
  });

  it('заказ во время активного отпуска: отсчёт с даты окончания', () => {
    const window = windowAt(days(NOW, -1), days(NOW, 10));
    expect(shiftAcceptanceDeadline(NOW, window, slaDays)).toEqual(days(NOW, 10 + slaDays));
  });

  it('заказ до отпуска, но SLA упирается в его начало: отсчёт с окончания', () => {
    const window = windowAt(days(NOW, 1), days(NOW, 9));
    expect(shiftAcceptanceDeadline(NOW, window, slaDays)).toEqual(days(NOW, 9 + slaDays));
  });

  it('заказ до отпуска, SLA успевает до его начала: срок не меняется', () => {
    const window = windowAt(days(NOW, 10), days(NOW, 15));
    expect(shiftAcceptanceDeadline(NOW, window, slaDays)).toEqual(days(NOW, slaDays));
  });

  it('отпуск закончился — обычный SLA', () => {
    const window = windowAt(days(NOW, -10), days(NOW, -5));
    expect(shiftAcceptanceDeadline(NOW, window, slaDays)).toEqual(days(NOW, slaDays));
  });
});

function windowAt(from: Date, to: Date, mode: VacationWindow['mode'] = 'HIDE_BUY'): VacationWindow {
  return { from, to, mode };
}
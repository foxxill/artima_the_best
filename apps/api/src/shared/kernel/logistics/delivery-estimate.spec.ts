import { describe, expect, it } from 'vitest';
import {
  STUB_HANDLING_DAYS,
  STUB_TRANSIT_DAYS_MAX,
  STUB_TRANSIT_DAYS_MIN,
  StubDeliveryEstimator,
} from './delivery-estimate.js';

const NOW = new Date('2026-03-01T00:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

function day(offset: number): Date {
  return new Date(NOW.getTime() + offset * DAY_MS);
}

describe('StubDeliveryEstimator (ST-16)', () => {
  const estimator = new StubDeliveryEstimator();

  it('наличие: обработка и транзит от «сейчас»', () => {
    const estimate = estimator.estimate({ now: NOW, shipFrom: NOW, shipTo: NOW });

    expect(estimate.minDays).toBe(STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MIN);
    expect(estimate.maxDays).toBe(STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MAX);
    expect(estimate.minDate).toEqual(day(estimate.minDays));
    expect(estimate.maxDate).toEqual(day(estimate.maxDays));
  });

  it('изготовление на заказ: диапазон начинается с минимума срока', () => {
    const estimate = estimator.estimate({ now: NOW, shipFrom: day(5), shipTo: day(10) });

    expect(estimate.minDays).toBe(5 + STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MIN);
    expect(estimate.maxDays).toBe(10 + STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MAX);
  });

  it('предзаказ: обе даты считаются от даты отправки', () => {
    const shipDate = day(30);
    const estimate = estimator.estimate({ now: NOW, shipFrom: shipDate, shipTo: shipDate });

    expect(estimate.minDays).toBe(30 + STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MIN);
    expect(estimate.maxDays).toBe(30 + STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MAX);
  });

  it('активный отпуск: отправка начинается после окончания окна', () => {
    const vacation = { from: day(-2), to: day(4), mode: 'EXTEND_LEAD_TIME' as const };
    const estimate = estimator.estimate({ now: NOW, shipFrom: NOW, shipTo: NOW, vacation });

    expect(estimate.minDays).toBe(4 + STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MIN);
    expect(estimate.maxDays).toBe(4 + STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MAX);
  });

  it('запланированный отпуск удлиняет срок, который в него попадает', () => {
    // Окно 10–15 день: дата отправки 12-го дня попадает в окно и сдвигается на 5 дней.
    const vacation = { from: day(10), to: day(15), mode: 'EXTEND_LEAD_TIME' as const };
    const estimate = estimator.estimate({ now: NOW, shipFrom: day(12), shipTo: day(12), vacation });

    expect(estimate.minDays).toBe(12 + 5 + STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MIN);
    expect(estimate.maxDays).toBe(12 + 5 + STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MAX);
  });

  it('срок до начала запланированного отпуска не сдвигается', () => {
    const vacation = { from: day(10), to: day(15), mode: 'EXTEND_LEAD_TIME' as const };
    const estimate = estimator.estimate({ now: NOW, shipFrom: day(2), shipTo: day(2), vacation });

    expect(estimate.minDays).toBe(2 + STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MIN);
    expect(estimate.maxDays).toBe(2 + STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MAX);
  });

  it('отпуск в прошлом не влияет на диапазон', () => {
    const vacation = { from: day(-10), to: day(-5), mode: 'HIDE_BUY' as const };
    const estimate = estimator.estimate({ now: NOW, shipFrom: NOW, shipTo: NOW, vacation });

    expect(estimate.minDays).toBe(STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MIN);
    expect(estimate.maxDays).toBe(STUB_HANDLING_DAYS + STUB_TRANSIT_DAYS_MAX);
  });
});

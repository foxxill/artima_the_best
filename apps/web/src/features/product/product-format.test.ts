import { describe, expect, it } from 'vitest';
import { formatDeliveryRange, formatSeller } from './product-format';

describe('formatSeller (PDP-02)', () => {
  it('подписывает тип лица и регистрационные данные', () => {
    expect(
      formatSeller({ entityType: 'IP', registrationData: 'ИНН 770000000000', country: 'Россия' }),
    ).toBe('ИП · ИНН 770000000000');
    expect(
      formatSeller({ entityType: 'SELF_EMPLOYED', registrationData: 'ИНН 123', country: null }),
    ).toBe('Самозанятый · ИНН 123');
  });

  it('неизвестный тип лица — нейтральная подпись', () => {
    expect(
      formatSeller({ entityType: 'OTHER', registrationData: 'рег. данные', country: null }),
    ).toBe('Продавец · рег. данные');
  });
});

describe('formatDeliveryRange (PDP-06)', () => {
  it('диапазон дат в одном месяце', () => {
    expect(
      formatDeliveryRange({
        minDate: '2026-01-05T12:00:00.000Z',
        maxDate: '2026-01-09T12:00:00.000Z',
        minDays: 4,
        maxDays: 8,
      }),
    ).toBe('5 января — 9 января');
  });

  it('одна дата показывается один раз', () => {
    expect(
      formatDeliveryRange({
        minDate: '2026-01-05T12:00:00.000Z',
        maxDate: '2026-01-05T12:00:00.000Z',
        minDays: 4,
        maxDays: 4,
      }),
    ).toBe('5 января');
  });

  it('некорректные даты — запасной вариант в днях', () => {
    expect(
      formatDeliveryRange({ minDate: 'мусор', maxDate: 'мусор', minDays: 4, maxDays: 8 }),
    ).toBe('4–8 дн.');
  });
});

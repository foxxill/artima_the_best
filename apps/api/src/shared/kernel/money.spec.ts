import { describe, expect, it } from 'vitest';
import { DomainError } from './errors/domain-error.js';
import { assertMinor, formatRub, splitOrderAmounts } from './money.js';

describe('splitOrderAmounts', () => {
  it('берёт комиссию только с товаров, не с доставки', () => {
    const amounts = splitOrderAmounts(199_900, 50_000, 1000);

    expect(amounts).toEqual({
      itemsTotalMinor: 199_900,
      shippingCostMinor: 50_000,
      totalMinor: 249_900,
      platformFeeMinor: 19_990,
      sellerPayoutMinor: 229_910,
    });
  });

  it('округляет комиссию вниз, остаток отдаёт мастеру', () => {
    const amounts = splitOrderAmounts(1_999, 0, 1000);

    expect(amounts.platformFeeMinor).toBe(199);
    expect(amounts.sellerPayoutMinor).toBe(1_800);
  });

  it('при нулевой ставке мастер получает всю сумму', () => {
    const amounts = splitOrderAmounts(100_000, 30_000, 0);

    expect(amounts.platformFeeMinor).toBe(0);
    expect(amounts.sellerPayoutMinor).toBe(130_000);
  });

  it('при 100% комиссии мастер получает только доставку', () => {
    const amounts = splitOrderAmounts(100_000, 30_000, 10_000);

    expect(amounts.platformFeeMinor).toBe(100_000);
    expect(amounts.sellerPayoutMinor).toBe(30_000);
  });

  it('сохраняет инвариант fee + payout === total на разных суммах', () => {
    for (const items of [1, 7, 999, 12_345, 987_654]) {
      for (const shipping of [0, 1, 50_000]) {
        const amounts = splitOrderAmounts(items, shipping, 1250);
        expect(amounts.platformFeeMinor + amounts.sellerPayoutMinor).toBe(amounts.totalMinor);
      }
    }
  });

  it('отклоняет отрицательную сумму', () => {
    expect(() => splitOrderAmounts(-1, 0, 1000)).toThrowError(DomainError);
  });

  it('отклоняет дробную сумму', () => {
    expect(() => splitOrderAmounts(10.5, 0, 1000)).toThrowError(DomainError);
  });

  it('отклоняет ставку вне диапазона 0..10000 bps', () => {
    expect(() => splitOrderAmounts(100, 0, 10_001)).toThrowError(DomainError);
    expect(() => splitOrderAmounts(100, 0, -1)).toThrowError(DomainError);
    expect(() => splitOrderAmounts(100, 0, 10.5)).toThrowError(DomainError);
  });
});

describe('assertMinor', () => {
  it('возвращает значение и код ошибки для некорректного', () => {
    expect(assertMinor(0)).toBe(0);
    try {
      assertMinor(Number.NaN, 'priceMinor');
      expect.unreachable('должно было упасть');
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError);
      expect((error as DomainError).code).toBe('INVALID_MONEY');
      expect((error as DomainError).meta).toEqual({ value: Number.NaN, label: 'priceMinor' });
    }
  });
});

describe('formatRub', () => {
  it('форматирует копейки в рубли', () => {
    expect(formatRub(0)).toBe('0,00 ₽');
    expect(formatRub(5)).toBe('0,05 ₽');
    expect(formatRub(199_900)).toBe('1999,00 ₽');
    expect(formatRub(-1_250)).toBe('-12,50 ₽');
  });
});

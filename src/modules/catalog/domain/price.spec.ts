import { describe, expect, it } from 'vitest';
import { calculatePriceFrom } from './price.js';

describe('calculatePriceFrom', () => {
  it('берёт минимум по активным вариантам', () => {
    expect(
      calculatePriceFrom([
        { priceMinor: 500_00, isActive: true },
        { priceMinor: 320_00, isActive: true },
        { priceMinor: 100_00, isActive: false },
      ]),
    ).toBe(320_00);
  });

  it('без активных вариантов возвращает null — публиковать нечего', () => {
    expect(calculatePriceFrom([{ priceMinor: 100_00, isActive: false }])).toBeNull();
    expect(calculatePriceFrom([])).toBeNull();
  });
});

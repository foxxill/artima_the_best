import { describe, expect, it } from 'vitest';
import { isNewProduct } from './date';

const NOW = new Date('2026-11-27T12:00:00.000Z');

describe('isNewProduct', () => {
  it('товар моложе 14 дней — новый', () => {
    expect(isNewProduct('2026-11-20T12:00:00.000Z', NOW)).toBe(true);
  });

  it('товар старше 14 дней — не новый', () => {
    expect(isNewProduct('2026-11-01T12:00:00.000Z', NOW)).toBe(false);
  });

  it('пустая и будущая дата — не новый', () => {
    expect(isNewProduct(null, NOW)).toBe(false);
    expect(isNewProduct('2026-12-01T12:00:00.000Z', NOW)).toBe(false);
    expect(isNewProduct('не-дата', NOW)).toBe(false);
  });
});

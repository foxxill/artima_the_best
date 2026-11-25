import { describe, expect, it } from 'vitest';
import { isValidEmail, normalizeEmail } from './email.js';

describe('email', () => {
  it('нормализует регистр и пробелы', () => {
    expect(normalizeEmail('  Anna.Petrova@Example.COM ')).toBe('anna.petrova@example.com');
  });

  it('пропускает адрес с доменом и точкой', () => {
    expect(isValidEmail('anna@example.com')).toBe(true);
    expect(isValidEmail('anna.petrova+art@example.ru')).toBe(true);
  });

  it('отклоняет адрес без домена верхнего уровня — его не пропустит и CHECK в БД', () => {
    expect(isValidEmail('anna@localhost')).toBe(false);
    expect(isValidEmail('anna')).toBe(false);
    expect(isValidEmail('@example.com')).toBe(false);
    expect(isValidEmail('anna petrova@example.com')).toBe(false);
  });
});

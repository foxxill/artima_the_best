import { describe, expect, it } from 'vitest';
import { formatMinor, minorToRublesInput, parseRubles } from './money';

describe('parseRubles', () => {
  it('принимает запятую, точку и пробелы', () => {
    expect(parseRubles('1234')).toBe(123_400);
    expect(parseRubles('1 234,5')).toBe(123_450);
    expect(parseRubles(' 99.99 ')).toBe(9_999);
  });

  it('отклоняет мусор и суммы с лишними знаками', () => {
    expect(parseRubles('')).toBeNull();
    expect(parseRubles('abc')).toBeNull();
    expect(parseRubles('12,345')).toBeNull();
    expect(parseRubles('-10')).toBeNull();
  });
});

describe('formatMinor', () => {
  it('форматирует копейки в рубли', () => {
    expect(formatMinor(123_456)).toMatch(/1\s234,56/);
    expect(formatMinor(0)).toMatch(/0/);
  });
});

describe('minorToRublesInput', () => {
  it('убирает лишние нули для input', () => {
    expect(minorToRublesInput(123_400)).toBe('1234');
    expect(minorToRublesInput(123_450)).toBe('1234.5');
  });
});

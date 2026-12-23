import { describe, expect, it } from 'vitest';
import {
  MAX_PRODUCT_SLUG_LENGTH,
  isValidProductSlug,
  slugifyTitle,
  withSlugSuffix,
  withSlugTail,
} from './slug.js';

describe('slugifyTitle', () => {
  it('транслитерирует русское название в адрес', () => {
    expect(slugifyTitle('Плед крупной вязки')).toBe('pled-krupnoy-vyazki');
  });

  it('кавычки, проценты и пробелы превращает в один дефис', () => {
    expect(slugifyTitle('Свеча «Дым костра» 100% лён')).toBe('svecha-dym-kostra-100-len');
  });

  it('сохраняет латиницу, цифры и нормализует регистр', () => {
    expect(slugifyTitle('  Handmade Tote 2.0  ')).toBe('handmade-tote-2-0');
  });

  it('длинное название обрезает до 120 символов без дефиса на конце', () => {
    const slug = slugifyTitle('Очень длинное название товара '.repeat(12));

    expect(slug.length).toBeLessThanOrEqual(MAX_PRODUCT_SLUG_LENGTH);
    expect(slug.endsWith('-')).toBe(false);
    expect(isValidProductSlug(slug)).toBe(true);
  });

  it('когда из названия не выходит трёх символов — отдаёт запасной адрес', () => {
    expect(slugifyTitle('')).toBe('tovar');
    expect(slugifyTitle('Я')).toBe('tovar');
    expect(slugifyTitle('😀😀😀')).toBe('tovar');
  });

  it('результат всегда проходит формат БД', () => {
    for (const title of ['Плед', 'Свеча «Сосна»', 'Набор из трёх свечей', 'A', 'Футболка 100% хлопок']) {
      expect(isValidProductSlug(slugifyTitle(title))).toBe(true);
    }
  });
});

describe('withSlugSuffix', () => {
  it('первый кандидат — базовый адрес, дальше нумерованные суффиксы', () => {
    expect(withSlugSuffix('pled', 1)).toBe('pled');
    expect(withSlugSuffix('pled', 2)).toBe('pled-2');
    expect(withSlugSuffix('pled', 12)).toBe('pled-12');
  });

  it('подрезает базу, чтобы адрес с суффиксом остался в лимите', () => {
    const base = 'a'.repeat(MAX_PRODUCT_SLUG_LENGTH);
    const slug = withSlugSuffix(base, 2);

    expect(slug.length).toBe(MAX_PRODUCT_SLUG_LENGTH);
    expect(slug.endsWith('-2')).toBe(true);
    expect(slug).not.toContain('--');
  });

  it('не оставляет двойной дефис, если база обрезалась по дефису', () => {
    const base = `${'a'.repeat(MAX_PRODUCT_SLUG_LENGTH - 3)}-cc`;
    const slug = withSlugSuffix(base, 2);

    expect(slug).not.toContain('--');
    expect(isValidProductSlug(slug)).toBe(true);
  });
});

describe('withSlugTail', () => {
  it('добавляет случайный хвост в нижнем регистре', () => {
    expect(withSlugTail('pled', 'A1B2C3')).toBe('pled-a1b2c3');
  });

  it('без пригодного хвоста возвращает базовый адрес', () => {
    expect(withSlugTail('pled', '')).toBe('pled');
    expect(withSlugTail('pled', '---')).toBe('pled');
  });
});

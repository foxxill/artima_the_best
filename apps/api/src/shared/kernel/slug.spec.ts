import { describe, expect, it } from 'vitest';
import {
  isValidSlug,
  slugifyText,
  withSlugSuffix,
  withSlugTail,
  type SlugRules,
} from './slug.js';

const SHOP_RULES: SlugRules = { minLength: 3, maxLength: 60, fallback: 'brend' };
const COLLECTION_RULES: SlugRules = { minLength: 3, maxLength: 120, fallback: 'podborka' };

describe('slugifyText', () => {
  it('транслитерирует название и склеивает пробелы дефисом', () => {
    expect(slugifyText('Керамика у моря', SHOP_RULES)).toBe('keramika-u-morya');
    expect(slugifyText('Лимит', COLLECTION_RULES)).toBe('limit');
  });

  it('подставляет запасной адрес из правил, если из названия не вышло трёх символов', () => {
    expect(slugifyText('Я', SHOP_RULES)).toBe('brend');
    expect(slugifyText('', COLLECTION_RULES)).toBe('podborka');
  });

  it('соблюдает лимит длины своих правил', () => {
    const slug = slugifyText('Очень длинное название бренда '.repeat(6), SHOP_RULES);

    expect(slug.length).toBeLessThanOrEqual(60);
    expect(isValidSlug(slug, SHOP_RULES)).toBe(true);
  });
});

describe('withSlugSuffix и withSlugTail', () => {
  it('нумерует занятые адреса в пределах лимита правил', () => {
    const slug = withSlugSuffix('a'.repeat(60), 2, SHOP_RULES);

    expect(slug.length).toBe(60);
    expect(slug.endsWith('-2')).toBe(true);
    expect(isValidSlug(slug, SHOP_RULES)).toBe(true);
  });

  it('добавляет случайный хвост', () => {
    expect(withSlugTail('limit', 'A1B2C3', COLLECTION_RULES)).toBe('limit-a1b2c3');
  });
});

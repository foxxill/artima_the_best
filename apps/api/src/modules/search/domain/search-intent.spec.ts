import { describe, expect, it } from 'vitest';
import { detectIntent } from './search-intent.js';

const context = {
  brandMatched: false,
  materialWords: ['керамика', 'лен', 'шерсть'],
};

describe('detectIntent', () => {
  it('товар по умолчанию', () => {
    expect(detectIntent('синяя керамика ваза', context)).toBe('PRODUCT');
    expect(detectIntent('', context)).toBe('PRODUCT');
  });

  it('подарок: «подарок маме до 80»', () => {
    expect(detectIntent('подарок маме до 80', context)).toBe('GIFT');
    expect(detectIntent('подарок на день рождения', context)).toBe('GIFT');
  });

  it('вопрос и служебные темы', () => {
    expect(detectIntent('как ухаживать за керамикой', context)).toBe('INFO');
    expect(detectIntent('доставка и возврат', context)).toBe('INFO');
  });

  it('материал: запрос целиком из слов материалов', () => {
    expect(detectIntent('керамика', context)).toBe('MATERIAL');
    expect(detectIntent('лен шерсть', context)).toBe('MATERIAL');
  });

  it('бренд: совпадение с названием или префикс «бренд»', () => {
    expect(detectIntent('мастерская анны', { ...context, brandMatched: true })).toBe('BRAND');
    expect(detectIntent('бренд керамика', context)).toBe('BRAND');
  });
});

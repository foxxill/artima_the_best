import { describe, expect, it } from 'vitest';
import {
  applySynonyms,
  normalizeQuery,
  stemWord,
  transliterateLatinToCyrillic,
  transliterateLatinWords,
} from './query-normalization.js';

describe('normalizeQuery', () => {
  it('нижний регистр, ё → е, пунктуация и лишние пробелы', () => {
    expect(normalizeQuery('  Синяя   КЕРАМИЧЕСКАЯ  ваза, до 100 ₽! ')).toBe(
      'синяя керамическая ваза до 100',
    );
    expect(normalizeQuery('Пледы ёлки')).toBe('пледы елки');
  });
});

describe('transliterateLatinToCyrillic', () => {
  it('«ceramika» → «керамика», «svecha» → «свеча», «pled» → «плед»', () => {
    expect(transliterateLatinToCyrillic('ceramika')).toBe('керамика');
    expect(transliterateLatinToCyrillic('svecha')).toBe('свеча');
    expect(transliterateLatinToCyrillic('pled')).toBe('плед');
    expect(transliterateLatinToCyrillic('vaza')).toBe('ваза');
  });

  it('кириллица и цифры не меняются', () => {
    expect(transliterateLatinToCyrillic('керамика 100')).toBe('керамика 100');
  });
});

describe('transliterateLatinWords', () => {
  it('трогает только слова с латиницей', () => {
    expect(transliterateLatinWords('синяя ceramika vaza')).toBe('синяя керамика ваза');
  });

  it('слова с цифрами не транслитерируются', () => {
    expect(transliterateLatinWords('e2e 3d')).toBe('e2e 3d');
  });
});

describe('applySynonyms', () => {
  const synonyms = new Map([
    ['керамическая', 'керамика'],
    ['вазы', 'ваза'],
    ['кружка', 'чашка'],
    ['на день рождения', 'подарок'],
  ]);

  it('заменяет целые слова и фразы', () => {
    expect(applySynonyms('синяя керамическая вазы', synonyms)).toBe('синяя керамика ваза');
    expect(applySynonyms('кружка на день рождения', synonyms)).toBe('чашка подарок');
  });

  it('не трогает слово внутри другого слова', () => {
    expect(applySynonyms('кружка-термос', synonyms)).toBe('кружка-термос');
  });
});

describe('stemWord', () => {
  it('сводит словоформы к одной основе', () => {
    expect(stemWord('свечи')).toBe(stemWord('свеча'));
    expect(stemWord('пледы')).toBe(stemWord('плед'));
    expect(stemWord('вазы')).toBe(stemWord('ваза'));
  });
});

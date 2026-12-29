import { describe, expect, it } from 'vitest';
import type { SearchTaxonomySnapshot } from '../../../shared/kernel/catalog/search-taxonomy.port.js';
import {
  collectMaterialWords,
  extractQuery,
  parsePriceConstraint,
} from './attribute-extraction.js';

const taxonomy: SearchTaxonomySnapshot = {
  categories: [
    { slug: 'pledy', name: 'Пледы', path: '/dom/pledy/' },
    { slug: 'keramika', name: 'Керамика', path: '/dom/keramika/' },
  ],
  definitions: [
    {
      code: 'material',
      name: 'Материал',
      type: 'MULTISELECT',
      isFilterable: true,
      options: [
        {
          slug: 'keramika',
          value: 'Керамика',
          synonyms: ['керамическая', 'керамический'],
          productCount: 3,
        },
        { slug: 'sherst', value: 'Шерсть', synonyms: ['шерстяной'], productCount: 2 },
      ],
    },
    {
      code: 'color',
      name: 'Цвет',
      type: 'SELECT',
      isFilterable: true,
      options: [{ slug: 'sinij', value: 'Синий', synonyms: ['синяя', 'синий'], productCount: 2 }],
    },
    {
      code: 'note',
      name: 'Заметка',
      type: 'TEXT',
      isFilterable: false,
      options: [],
    },
  ],
};

describe('parsePriceConstraint', () => {
  it('«до 100» — верхняя граница в копейках', () => {
    expect(parsePriceConstraint('ваза до 100')).toEqual({
      minPriceMinor: null,
      maxPriceMinor: 10_000,
      confidence: 0.9,
    });
  });

  it('«от 500 до 1000» — диапазон', () => {
    expect(parsePriceConstraint('от 500 до 1000')).toEqual({
      minPriceMinor: 50_000,
      maxPriceMinor: 100_000,
      confidence: 0.95,
    });
  });

  it('«10к» и «3000 руб» — тысячи и рубли', () => {
    expect(parsePriceConstraint('плед 10к').maxPriceMinor).toBe(1_000_000);
    expect(parsePriceConstraint('плед 3000 руб').maxPriceMinor).toBe(300_000);
  });

  it('без цены — пустая граница', () => {
    expect(parsePriceConstraint('плед крупной вязки')).toEqual({
      minPriceMinor: null,
      maxPriceMinor: null,
      confidence: 0,
    });
  });
});

describe('extractQuery', () => {
  it('извлекает цену, категорию, материал и цвет', () => {
    const result = extractQuery('синяя керамика ваза до 100', taxonomy);

    expect(result.categorySlug).toBe('keramika');
    expect(result.categoryPath).toBe('/dom/keramika/');
    expect(result.maxPriceMinor).toBe(10_000);
    expect(result.chips.map((chip) => chip.code)).toEqual([
      'price',
      'category',
      'material',
      'color',
    ]);
    expect(result.confidence).toBe(0.94);
  });

  it('skip снимает чип и его фильтр', () => {
    const result = extractQuery('синяя керамика ваза до 100', taxonomy, {
      skip: ['price', 'color'],
    });

    expect(result.chips.map((chip) => chip.code)).toEqual(['category', 'material']);
    expect(result.maxPriceMinor).toBeNull();
  });

  it('категория по основе слова: «плед» находит «Пледы»', () => {
    const result = extractQuery('плед', taxonomy);

    expect(result.categorySlug).toBe('pledy');
    expect(result.chips[0]).toMatchObject({ kind: 'CATEGORY', confidence: 0.85 });
  });

  it('нефильтруемые определения чипов не дают', () => {
    const result = extractQuery('заметка', taxonomy);

    expect(result.chips).toEqual([]);
    expect(result.confidence).toBe(0);
  });
});

describe('collectMaterialWords', () => {
  it('собирает значения и синонимы определений «Материал»', () => {
    const words = collectMaterialWords(taxonomy);

    expect(words).toContain('керамика');
    expect(words).toContain('керамическая');
    expect(words).toContain('шерсть');
    expect(words).not.toContain('синий');
  });
});

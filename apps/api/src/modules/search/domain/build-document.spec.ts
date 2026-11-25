import { describe, expect, it } from 'vitest';
import { buildDocument } from './build-document.js';
import type { DocumentSource } from './document-source.js';

function source(overrides: Partial<DocumentSource> = {}): DocumentSource {
  return {
    title: 'Плед из шерсти мериноса',
    categoryPath: 'Дом и интерьер / Текстиль / Пледы',
    materials: ['шерсть', 'акрил'],
    tags: ['уют', 'скандинавский стиль'],
    description: 'Тёплый плед крупной вязки',
    variants: [
      { title: 'Серый 130x170', attributes: { цвет: 'серый' } },
      { title: 'Бежевый 130x170', attributes: {} },
    ],
    ...overrides,
  };
}

describe('buildDocument', () => {
  it('собирает документ в фиксированном формате', () => {
    expect(buildDocument(source())).toBe(
      [
        'Плед из шерсти мериноса.',
        'Категория: Дом и интерьер / Текстиль / Пледы.',
        'Материалы: шерсть, акрил.',
        'Теги: уют, скандинавский стиль.',
        'Описание: Тёплый плед крупной вязки',
        'Варианты: Серый 130x170 (цвет: серый); Бежевый 130x170.',
      ].join('\n'),
    );
  });

  it('не добавляет пустые секции и чистит списки', () => {
    const document = buildDocument(
      source({
        categoryPath: '  ',
        materials: ['', '  '],
        tags: [],
        description: '   ',
        variants: [],
      }),
    );

    expect(document).toBe('Плед из шерсти мериноса.');
  });

  it('схлопывает пробелы и переводы строк: хеш не зависит от форматирования', () => {
    const withSpaces = buildDocument(
      source({ description: 'Тёплый\nплед   крупной\tвязки', title: '  Плед  из шерсти  ' }),
    );
    const compact = buildDocument(
      source({ description: 'Тёплый плед крупной вязки', title: 'Плед из шерсти' }),
    );

    expect(withSpaces).toBe(compact);
  });

  it('не включает цену, остаток и картинки', () => {
    const document = buildDocument(source());

    expect(document).not.toContain('http');
    expect(document).not.toContain('остат');
    expect(document).not.toContain('₽');
  });

  it('не дублирует точку в заголовке и описании', () => {
    const document = buildDocument(source({ title: 'Плед.', description: 'Тёплый плед.' }));

    expect(document.split('\n')[0]).toBe('Плед.');
    expect(document).toContain('Описание: Тёплый плед.');
  });
});

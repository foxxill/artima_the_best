import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DESCRIPTION,
  DEFAULT_TITLE,
  DESCRIPTION_MAX_LENGTH,
  absoluteUrl,
  buildSeoHead,
  pageTitle,
  truncateDescription,
} from './seo';

const ORIGIN = 'https://shop.example.com';

describe('seo: сборка тегов страницы (этап 4.7)', () => {
  it('заголовок страницы получает бренд, пустой — заголовок главной', () => {
    expect(pageTitle('Плед крупной вязки')).toBe('Плед крупной вязки — ARTIMA');
    expect(pageTitle('   ')).toBe(DEFAULT_TITLE);
  });

  it('описание схлопывает пробелы, пустое заменяется описанием по умолчанию', () => {
    expect(truncateDescription('  Тёплый \n плед  ручной вязки ')).toBe('Тёплый плед ручной вязки');
    expect(truncateDescription(null)).toBe(DEFAULT_DESCRIPTION);
    expect(truncateDescription('   ')).toBe(DEFAULT_DESCRIPTION);
  });

  it('длинное описание обрезается по границе слова с многоточием', () => {
    const long = 'слово '.repeat(60).trim();
    const result = truncateDescription(long);

    expect(result.length).toBeLessThanOrEqual(DESCRIPTION_MAX_LENGTH);
    expect(result.endsWith('…')).toBe(true);
    expect(result).not.toContain('сло…');
  });

  it('абсолютный адрес: путь склеивается с origin, внешняя ссылка не меняется', () => {
    expect(absoluteUrl(`${ORIGIN}/`, '/p/pled-p1')).toBe(`${ORIGIN}/p/pled-p1`);
    expect(absoluteUrl(ORIGIN, 'https://cdn.example.com/a.jpg')).toBe(
      'https://cdn.example.com/a.jpg',
    );
  });

  it('canonical и OG: карточка товара с картинкой получает summary_large_image', () => {
    const head = buildSeoHead(
      {
        title: 'Плед крупной вязки',
        description: 'Тёплый плед ручной вязки',
        canonicalPath: '/p/pled-krupnoy-vyazki-p1',
        image: 'https://cdn.example.com/pled-1.jpg',
        type: 'product',
      },
      ORIGIN,
    );

    expect(head.title).toBe('Плед крупной вязки — ARTIMA');
    expect(head.canonicalUrl).toBe(`${ORIGIN}/p/pled-krupnoy-vyazki-p1`);
    expect(head.robots).toBeNull();
    expect(head.og).toMatchObject({
      title: 'Плед крупной вязки — ARTIMA',
      description: 'Тёплый плед ручной вязки',
      url: `${ORIGIN}/p/pled-krupnoy-vyazki-p1`,
      type: 'product',
      image: 'https://cdn.example.com/pled-1.jpg',
      siteName: 'ARTIMA',
    });
    expect(head.twitterCard).toBe('summary_large_image');
  });

  it('noindex для низкоценных страниц: robots и отсутствие canonical', () => {
    const head = buildSeoHead({ title: 'Поиск: «плед»', noindex: true }, ORIGIN);

    expect(head.robots).toBe('noindex, follow');
    expect(head.canonicalUrl).toBeNull();
    expect(head.og.url).toBeNull();
    expect(head.og.image).toBeNull();
    expect(head.twitterCard).toBe('summary');
  });

  it('полный заголовок главной не дублирует бренд', () => {
    const head = buildSeoHead({ fullTitle: DEFAULT_TITLE, canonicalPath: '/' }, ORIGIN);

    expect(head.title).toBe(DEFAULT_TITLE);
    expect(head.canonicalUrl).toBe(`${ORIGIN}/`);
  });
});

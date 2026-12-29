import { describe, expect, it } from 'vitest';
import {
  ROBOTS_DISALLOW,
  STATIC_SITEMAP_PATHS,
  absoluteUrl,
  buildRobotsTxt,
  buildSitemapXml,
  escapeXml,
  sitemapBrandPath,
  sitemapCategoryPath,
  sitemapCollectionPath,
  sitemapDate,
  sitemapProductPath,
} from './sitemap.js';

describe('sitemap: адреса витрины (этап 4.7)', () => {
  it('категория: корень и подкатегория, глубже двух уровней адреса нет', () => {
    expect(sitemapCategoryPath({ slug: 'dom', path: '/dom/', depth: 0 })).toBe('/c/dom');
    expect(
      sitemapCategoryPath({ slug: 'tekstil', path: '/dom/tekstil/', depth: 1 }),
    ).toBe('/c/dom/tekstil');
    expect(
      sitemapCategoryPath({ slug: 'pledy', path: '/dom/tekstil/pledy/', depth: 2 }),
    ).toBeNull();
    expect(sitemapCategoryPath({ slug: 'sirota', path: '///', depth: 1 })).toBeNull();
  });

  it('товар, бренд и подборка: канонические адреса D-07', () => {
    expect(sitemapProductPath('pled-krupnoy-vyazki', 'p1')).toBe('/p/pled-krupnoy-vyazki-p1');
    expect(sitemapBrandPath('keramika')).toBe('/b/keramika');
    expect(sitemapCollectionPath('limit')).toBe('/selects/limit');
  });

  it('спецсимволы в адресе экранируются для XML', () => {
    expect(escapeXml(`a&b<c>"d"'e'`)).toBe('a&amp;b&lt;c&gt;&quot;d&quot;&apos;e&apos;');
    expect(sitemapProductPath('a&b', 'p1')).toBe('/p/a%26b-p1');
  });

  it('абсолютный адрес склеивается без двойного слэша', () => {
    expect(absoluteUrl('https://shop.example.com/', '/p/x-1')).toBe(
      'https://shop.example.com/p/x-1',
    );
    expect(absoluteUrl('https://shop.example.com', 'sitemap.xml')).toBe(
      'https://shop.example.com/sitemap.xml',
    );
  });

  it('XML sitemap: заголовок, urlset, loc и lastmod датой W3C', () => {
    const xml = buildSitemapXml('https://shop.example.com', [
      { path: '/' },
      { path: '/p/pled-p1', lastModified: new Date('2026-03-05T12:30:00.000Z') },
    ]);

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain('<url><loc>https://shop.example.com/</loc></url>');
    expect(xml).toContain(
      '<url><loc>https://shop.example.com/p/pled-p1</loc><lastmod>2026-03-05</lastmod></url>',
    );
    expect(xml.trimEnd().endsWith('</urlset>')).toBe(true);
    expect(sitemapDate(new Date('2026-03-05T23:59:59.000Z'))).toBe('2026-03-05');
  });

  it('robots.txt: обход открыт, служебные разделы закрыты, sitemap указан', () => {
    const robots = buildRobotsTxt('https://shop.example.com/');

    expect(robots).toContain('User-agent: *');
    expect(robots).toContain('Allow: /');
    for (const path of ROBOTS_DISALLOW) {
      expect(robots).toContain(`Disallow: ${path}`);
    }
    expect(robots).toContain('Sitemap: https://shop.example.com/sitemap.xml');
    expect(robots).not.toContain('Disallow: /search');
  });

  it('статические разделы sitemap: главная, каталог, подборки и информационные страницы', () => {
    expect(STATIC_SITEMAP_PATHS).toContain('/');
    expect(STATIC_SITEMAP_PATHS).toContain('/categories');
    expect(STATIC_SITEMAP_PATHS).toContain('/selects');
    expect(STATIC_SITEMAP_PATHS).toContain('/about');
    expect(STATIC_SITEMAP_PATHS).not.toContain('/admin');
  });
});

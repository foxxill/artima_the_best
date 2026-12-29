/**
 * `sitemap.xml` и `robots.txt` витрины (`SYSF-06`, этап 4.7): чистые правила адресов
 * и сериализация. Адреса совпадают с публичной схемой web (`apps/web/src/app/paths.ts`,
 * `D-07`): `/c/{root}[/{sub}]`, `/p/{slug}-{id}`, `/b/{brand}`, `/selects/{slug}`.
 */

/** Один адрес sitemap: путь от корня сайта и (необязательно) дата изменения. */
export interface SitemapEntry {
  readonly path: string;
  readonly lastModified?: Date | null;
}

/** Витринные корни и информационные разделы: есть всегда, даже без данных. */
export const STATIC_SITEMAP_PATHS = [
  '/',
  '/categories',
  '/new',
  '/new-brands',
  '/brands',
  '/selects',
  '/about',
  '/how-we-curate',
  '/ai',
  '/for-brands',
  '/for-brands/terms',
  '/for-brands/apply',
  '/help',
  '/legal',
  '/status',
] as const;

/**
 * Закрытые и служебные разделы: `robots.txt` запрещает их обход. Поиск и листинги
 * с фильтрами здесь не перечислены — они закрыты мета-тегом `noindex` на странице,
 * чтобы робот мог увидеть запрет индексации.
 */
export const ROBOTS_DISALLOW = [
  '/admin',
  '/seller',
  '/account',
  '/cart',
  '/checkout',
  '/login',
  '/register',
  '/invite/',
  '/2fa',
  '/maintenance',
  '/orders/',
  '/dev/',
  '/pay/',
  '/for-brands/application/',
  '/api/',
] as const;

/** Предел товаров в одном sitemap: протокол допускает 50 000 адресов, стенду хватает 5000. */
export const SITEMAP_MAX_PRODUCTS = 5000;

/** Канонический адрес товара (`D-07`): `/p/{slug}-{id}`. */
export function sitemapProductPath(slug: string, id: string): string {
  return `/p/${encodeURIComponent(slug)}-${id}`;
}

/** Публичный адрес бренда: `/b/{brand}`. */
export function sitemapBrandPath(slug: string): string {
  return `/b/${encodeURIComponent(slug)}`;
}

/** Публичный адрес подборки: `/selects/{slug}`. */
export function sitemapCollectionPath(slug: string): string {
  return `/selects/${encodeURIComponent(slug)}`;
}

/**
 * Адрес категории: витрина знает два уровня (`/c/{root}` и `/c/{root}/{sub}`),
 * поэтому более глубокие ветки в sitemap не попадают — их товары доступны по
 * адресам категорий верхних уровней. `null` — адреса у категории нет.
 */
export function sitemapCategoryPath(category: {
  readonly slug: string;
  readonly path: string;
  readonly depth: number;
}): string | null {
  if (category.depth === 0) {
    return `/c/${encodeURIComponent(category.slug)}`;
  }
  if (category.depth === 1) {
    const root = category.path
      .split('/')
      .filter((segment) => segment.length > 0)[0];
    if (!root) {
      return null;
    }
    return `/c/${encodeURIComponent(root)}/${encodeURIComponent(category.slug)}`;
  }
  return null;
}

/** Экранирование текста для XML: `&`, `<`, `>`, кавычки. */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Абсолютный адрес: база без хвостового слэша плюс путь от корня. */
export function absoluteUrl(baseUrl: string, path: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

/** Дата `lastmod` в формате W3C (`YYYY-MM-DD`). */
export function sitemapDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** XML sitemap по протоколу sitemaps.org: один `<url>` на адрес. */
export function buildSitemapXml(baseUrl: string, entries: readonly SitemapEntry[]): string {
  const urls = entries.map((entry) => {
    const loc = escapeXml(absoluteUrl(baseUrl, entry.path));
    const lastmod = entry.lastModified
      ? `<lastmod>${sitemapDate(entry.lastModified)}</lastmod>`
      : '';
    return `  <url><loc>${loc}</loc>${lastmod}</url>`;
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}

/** `robots.txt`: обход витрины открыт, служебные разделы закрыты, sitemap указан. */
export function buildRobotsTxt(baseUrl: string): string {
  return [
    'User-agent: *',
    'Allow: /',
    ...ROBOTS_DISALLOW.map((path) => `Disallow: ${path}`),
    '',
    `Sitemap: ${absoluteUrl(baseUrl, '/sitemap.xml')}`,
    '',
  ].join('\n');
}

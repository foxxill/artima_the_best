/**
 * SEO-заголовки витрины (`SYSF-06`, `SOC-11`, этап 4.7): чистые правила сборки
 * `title`, `description`, canonical, robots и OG-тегов. Применение к `<head>` —
 * `ui/Seo.tsx`; адреса страниц — из `app/paths.ts`.
 */

export const SITE_NAME = 'ARTIMA';
export const DEFAULT_TITLE = 'ARTIMA — независимый дизайн, вещи с характером';
export const DEFAULT_DESCRIPTION =
  'ARTIMA — маркетплейс независимого дизайна: одежда, аксессуары, дом и коллекционное от авторов и мастерских. NOT FOR EVERYONE.';

/** Предел описания для поисковиков и OG: длиннее — обрезаем по границе слова. */
export const DESCRIPTION_MAX_LENGTH = 160;

export type SeoOgType = 'website' | 'product' | 'article';

export interface SeoInput {
  /** Заголовок страницы без бренда: «Плед крупной вязки» → «Плед крупной вязки — ARTIMA». */
  readonly title?: string | null;
  /** Полный заголовок как есть (главная): бренд уже внутри. */
  readonly fullTitle?: string | null;
  readonly description?: string | null;
  /** Канонический путь от корня сайта (`/p/slug-id`); `null` — canonical не ставится. */
  readonly canonicalPath?: string | null;
  /** Низкоценная страница (поиск, фильтры, служебные): `noindex, follow`. */
  readonly noindex?: boolean;
  /** Картинка превью: абсолютный URL или путь от корня. */
  readonly image?: string | null;
  readonly type?: SeoOgType;
}

export interface SeoHead {
  readonly title: string;
  readonly description: string;
  readonly canonicalUrl: string | null;
  /** `null` — мета-тег robots не нужен: страница индексируется по умолчанию. */
  readonly robots: string | null;
  readonly og: {
    readonly title: string;
    readonly description: string;
    readonly url: string | null;
    readonly type: SeoOgType;
    readonly image: string | null;
    readonly siteName: string;
  };
  readonly twitterCard: 'summary' | 'summary_large_image';
}

/** Заголовок страницы с брендом: пустой заголовок даёт заголовок главной. */
export function pageTitle(title: string): string {
  const value = title.trim();
  return value.length === 0 ? DEFAULT_TITLE : `${value} — ${SITE_NAME}`;
}

/** Описание для мета-тегов: схлопывает пробелы и обрезает по границе слова. */
export function truncateDescription(text: string | null | undefined): string {
  const value = (text ?? '').replace(/\s+/g, ' ').trim();
  if (value.length === 0) {
    return DEFAULT_DESCRIPTION;
  }
  if (value.length <= DESCRIPTION_MAX_LENGTH) {
    return value;
  }
  const cut = value.slice(0, DESCRIPTION_MAX_LENGTH - 1);
  const lastSpace = cut.lastIndexOf(' ');
  const trimmed = (lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trimEnd();
  return `${trimmed}…`;
}

/** Абсолютный адрес: внешние ссылки не трогаем, путь от корня склеиваем с origin. */
export function absoluteUrl(origin: string, path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const base = origin.replace(/\/+$/, '');
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

/** Полный набор SEO-тегов страницы: `title`, описание, canonical, robots и OG. */
export function buildSeoHead(input: SeoInput, origin: string): SeoHead {
  const title = input.fullTitle?.trim() || pageTitle(input.title ?? '');
  const description = truncateDescription(input.description);
  const canonicalUrl = input.canonicalPath ? absoluteUrl(origin, input.canonicalPath) : null;
  const image = input.image ? absoluteUrl(origin, input.image) : null;
  return {
    title,
    description,
    canonicalUrl,
    robots: input.noindex ? 'noindex, follow' : null,
    og: {
      title,
      description,
      url: canonicalUrl,
      type: input.type ?? 'website',
      image,
      siteName: SITE_NAME,
    },
    twitterCard: image ? 'summary_large_image' : 'summary',
  };
}

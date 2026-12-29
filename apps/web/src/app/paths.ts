/**
 * Публичные адреса витрины (этап 4.1 программы, `D-07`, `PRODUCT_MAP §9`).
 * Один источник путей: ссылки, канонические редиректы и разбор параметров живут здесь,
 * чтобы формат адреса менялся в одном месте.
 *
 * Схема: `/c/{category}`, `/c/{category}/{sub}`, `/tag/{tag}`, `/search?q=`,
 * `/p/{slug}-{id}`, `/p/{slug}-{id}/similar`, `/b/{brand}`, `/b/{brand}/terms`,
 * `/archive/{slug}-{id}`, `/new`, `/new-brands`, `/selects`, `/categories`.
 */

export function categoriesPath(): string {
  return '/categories';
}

export function categoryPath(slug: string): string {
  return `/c/${encodeURIComponent(slug)}`;
}

export function subcategoryPath(category: string, sub: string): string {
  return `/c/${encodeURIComponent(category)}/${encodeURIComponent(sub)}`;
}

export function tagPath(tag: string): string {
  return `/tag/${encodeURIComponent(tag)}`;
}

export function searchPath(query: string): string {
  return query.length > 0 ? `/search?q=${encodeURIComponent(query)}` : '/search';
}

/** Визуальный поиск (`AI-F05`, этап 5.2): выдача по сохранённому референсу. */
export function searchImagePath(refId: string): string {
  return `/search?image=${encodeURIComponent(refId)}`;
}

export function productPath(slug: string, id: string): string {
  return `/p/${encodeURIComponent(slug)}-${id}`;
}

export function productSimilarPath(slug: string, id: string): string {
  return `${productPath(slug, id)}/similar`;
}

export function brandPath(slug: string): string {
  return `/b/${encodeURIComponent(slug)}`;
}

export function brandTermsPath(slug: string): string {
  return `${brandPath(slug)}/terms`;
}

/** «О бренде и процессе» (`PUB-10`, этап 4.4). */
export function brandAboutPath(slug: string): string {
  return `${brandPath(slug)}/about`;
}

export function archivePath(slug: string, id: string): string {
  return `/archive/${encodeURIComponent(slug)}-${id}`;
}

/** Редакционная подборка ARTIMA SELECTS (`PDP-22`). */
export function collectionPath(slug: string): string {
  return `/selects/${encodeURIComponent(slug)}`;
}

/** Жалоба на товар (`PDP-20`): форма Trust & Safety появится в этапе 10.1. */
export function reportProductPath(productId: string): string {
  return `/report?product=${encodeURIComponent(productId)}`;
}

/** Параметры сортировки и фильтров листинга: переживают смену адреса раздела. */
const LISTING_FILTERS = ['sort', 'minRub', 'maxRub', 'inStock'] as const;

function copyParams(source: URLSearchParams, keys: readonly string[]): URLSearchParams {
  const target = new URLSearchParams();
  for (const key of keys) {
    const value = source.get(key);
    if (value) {
      target.set(key, value);
    }
  }
  return target;
}

function withQuery(path: string, params: URLSearchParams): string {
  const query = params.toString();
  return query.length > 0 ? `${path}?${query}` : path;
}

/**
 * Куда ведёт старый адрес `/catalog` (`D-07`): поиск — на `/search?q=`, категория —
 * на `/c/{slug}`, одна метка — на `/tag/{tag}`, остальное (метки-чипы и фильтры) —
 * в «Новинки» с теми же параметрами. Старый адрес живёт алиасом: клиентский
 * редирект заменяет его каноническим, серверный 301 невозможен — старый адрес
 * товара не содержит его id.
 */
export function legacyCatalogTarget(search: string): string {
  const params = new URLSearchParams(search);
  const query = (params.get('q') ?? '').trim();
  if (query.length > 0) {
    return searchPath(query);
  }

  const filters = copyParams(params, LISTING_FILTERS);
  const category = (params.get('category') ?? '').trim();
  if (category.length > 0) {
    return withQuery(categoryPath(category), filters);
  }

  const tags = (params.get('tags') ?? '')
    .split(',')
    .map((tag) => tag.trim())
    .filter((tag) => tag.length > 0);
  if (tags.length === 1) {
    return withQuery(tagPath(tags[0] as string), filters);
  }
  if (tags.length > 1) {
    filters.set('tags', tags.join(','));
  }
  return withQuery('/new', filters);
}

/**
 * Материализованный `path` категории (`/roditel/rebenok/`) → адрес витрины
 * `/c/{root}` или `/c/{root}/{slug}`: карточка товара отдаёт `category.path`,
 * но не глубину дерева.
 */
export function categoryPathFromMaterialized(path: string): string | null {
  const segments = path
    .split('/')
    .filter((segment) => segment.length > 0)
    .map((segment) => decodeURIComponent(segment));
  const root = segments[0];
  if (!root) {
    return null;
  }
  const last = segments[segments.length - 1] as string;
  return segments.length === 1 ? categoryPath(root) : subcategoryPath(root, last);
}
/**
 * Курированные обложки корневых категорий: статика из `public/design/categories/`.
 * Файлы — плейсхолдеры для демо (см. `public/design/CREDITS.md`); если файла нет или
 * категория не перечислена, `CategoryStrip` падает на обложку первого товара из API.
 */
const CATEGORY_COVERS: Readonly<Record<string, string>> = {
  odezhda: '/design/categories/odezhda.jpg',
  dom: '/design/categories/dom.jpg',
  personalizaciya: '/design/categories/personalizaciya.jpg',
  povsednevnost: '/design/categories/povsednevnost.jpg',
  kollektsionnoe: '/design/categories/kollektsionnoe.jpg',
};

export function curatedCategoryCover(slug: string): string | null {
  return CATEGORY_COVERS[slug] ?? null;
}

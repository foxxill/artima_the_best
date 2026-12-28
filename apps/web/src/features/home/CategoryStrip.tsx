import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { listProducts } from '../../api/catalog';
import type { Category } from '../../api/types';
import { categoriesPath, categoryPath } from '../../app/paths';
import { ArrowRightIcon } from '../../ui/icons';
import { ErrorBox, ProductGridLoading } from '../../ui/PageState';
import { shortCategoryName } from '../catalog/categories';
import { useCategories } from '../catalog/queries';
import { curatedCategoryCover } from './categoryCovers';

const TILE_GRID = 'grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-7';

/** Полоса корневых категорий с обложками и ссылкой «Все категории» — как в макете. */
export function CategoryStrip() {
  const categories = useCategories();

  if (categories.isPending) {
    return <ProductGridLoading count={7} className={TILE_GRID} />;
  }
  if (categories.error) {
    return <ErrorBox error={categories.error} />;
  }

  return (
    <section aria-labelledby="home-categories-title">
      <h2 id="home-categories-title" className="sr-only">
        Категории
      </h2>
      <ul className={TILE_GRID}>
        {categories.data.map((node) => (
          <CategoryTile key={node.id} node={node} />
        ))}
        <li>
          <Link
            to={categoriesPath()}
            className="flex aspect-[4/3] flex-col items-center justify-center gap-2 rounded-card border border-line bg-white/60 p-4 text-center no-underline hover:border-ink hover:no-underline"
          >
            <span className="text-sm font-bold">Все категории</span>
            <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </li>
      </ul>
    </section>
  );
}

function CategoryTile({ node }: { readonly node: Category }) {
  const curated = curatedCategoryCover(node.slug);
  const cover = useCategoryCover(node.slug, curated === null);
  const label = shortCategoryName(node);
  const src = curated ?? cover.data ?? null;

  return (
    <li>
      <Link
        to={categoryPath(node.slug)}
        title={node.name}
        className="group flex flex-col gap-2 no-underline hover:no-underline"
      >
        <span className="relative block aspect-[4/3] overflow-hidden rounded-card bg-card">
          {src ? (
            <img
              src={src}
              alt=""
              aria-hidden="true"
              width={600}
              height={450}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            />
          ) : (
            <span
              aria-hidden="true"
              className="grid h-full w-full place-items-center font-display text-4xl font-extrabold uppercase text-ink/15"
            >
              {label.slice(0, 1)}
            </span>
          )}
        </span>
        <span className="text-sm font-bold">{label}</span>
      </Link>
    </li>
  );
}

/**
 * Обложка плитки — первый товар категории: отдельного поля картинки у категории нет.
 * Ошибка запроса не ломает полосу: остаётся типографская плитка или курированная обложка.
 */
function useCategoryCover(categorySlug: string, enabled: boolean) {
  return useQuery({
    queryKey: ['category-cover', categorySlug] as const,
    queryFn: () => listProducts({ category: categorySlug, limit: 1 }),
    select: (page) => page.items[0]?.imageUrls[0] ?? null,
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
  });
}

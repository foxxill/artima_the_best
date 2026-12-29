import { Link } from 'react-router';
import type { ProductListItem } from '../../api/types';
import { buttonClass } from '../../ui/Button';
import { ArrowRightIcon } from '../../ui/icons';
import { EmptyState } from '../../ui/PageState';
import { ProductGrid } from '../catalog/ProductGrid';

const FEATURED_GRID = 'grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5';

/**
 * «Новое» на главной: свежие публикации из фолбэка `GET /api/home` (`PUB-01`, этап 4.6).
 * Это не «бестселлеры» и не редакционный отбор: сортировки по продажам в API нет,
 * а публикацию нельзя выдавать за рекомендацию ARTIMA (§6C спецификации).
 */
export function FeaturedProducts({ items }: { readonly items: readonly ProductListItem[] }) {
  return (
    <section aria-labelledby="home-new-title" className="grid gap-8 lg:grid-cols-[220px_1fr]">
      <header className="flex flex-col">
        <h2
          id="home-new-title"
          className="font-display text-4xl font-extrabold uppercase leading-[0.9] tracking-[-0.03em]"
        >
          NEW IN
        </h2>
        <p className="mt-3 text-sm font-bold">Свежие поступления</p>
        <Link to="/new" className={buttonClass('arrow', 'sm', 'mt-6 lg:mt-12')}>
          Смотреть все новинки
          <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </header>

      <div>
        {items.length === 0 ? (
          <EmptyState>Авторы ещё не опубликовали товары — загляните чуть позже.</EmptyState>
        ) : (
          <ProductGrid items={items} className={FEATURED_GRID} />
        )}
      </div>
    </section>
  );
}

import { Link } from 'react-router';
import { buttonClass } from '../../ui/Button';
import { ArrowRightIcon } from '../../ui/icons';
import { EmptyState, ErrorBox, ProductGridLoading } from '../../ui/PageState';
import { ProductGrid } from '../catalog/ProductGrid';
import { useProductList } from '../catalog/queries';

const FEATURED_COUNT = 5;
const FEATURED_GRID = 'grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5';

/**
 * «Новое» на главной: свежие публикации (`sort=new`).
 * Это не «бестселлеры» и не редакционный отбор: сортировки по продажам в API нет,
 * а публикацию нельзя выдавать за рекомендацию ARTIMA (§6C спецификации).
 */
export function FeaturedProducts() {
  const products = useProductList({ inStock: false, sort: 'new' });
  const items = products.data?.pages[0]?.items.slice(0, FEATURED_COUNT) ?? [];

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
        <Link to="/catalog" className={buttonClass('arrow', 'sm', 'mt-6 lg:mt-12')}>
          Смотреть все новинки
          <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </header>

      <div>
        {products.isPending ? (
          <ProductGridLoading count={FEATURED_COUNT} className={FEATURED_GRID} />
        ) : null}
        {products.error ? <ErrorBox error={products.error} /> : null}
        {products.data && items.length === 0 ? (
          <EmptyState>Авторы ещё не опубликовали товары — загляните чуть позже.</EmptyState>
        ) : null}
        {items.length > 0 ? <ProductGrid items={items} className={FEATURED_GRID} /> : null}
      </div>
    </section>
  );
}

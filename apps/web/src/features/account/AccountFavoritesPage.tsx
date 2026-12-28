import { Link } from 'react-router';
import { categoriesPath } from '../../app/paths';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { ProductGrid } from '../catalog/ProductGrid';
import { useFavorites } from '../community/queries';

/** Избранные товары покупателя (этап 8 «Демо v1»): только видимые позиции. */
export function AccountFavoritesPage() {
  const favorites = useFavorites();

  if (favorites.isPending) {
    return <PageLoading />;
  }
  if (favorites.error) {
    return <ErrorBox error={favorites.error} />;
  }

  const items = favorites.data ?? [];
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="label-micro">Покупки</p>
          <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">Избранное</h1>
          <p className="mt-1 text-sm text-muted">
            Товары, которые вы отметили сердечком. Скрытые и снятые с продажи исчезают сами.
          </p>
        </div>
        <Link to={categoriesPath()} className="text-sm">
          В каталог →
        </Link>
      </div>

      {items.length === 0 ? (
        <EmptyState>
          В избранном пока пусто. <Link to={categoriesPath()}>Перейти в каталог →</Link>
        </EmptyState>
      ) : (
        <ProductGrid items={items} />
      )}
    </div>
  );
}

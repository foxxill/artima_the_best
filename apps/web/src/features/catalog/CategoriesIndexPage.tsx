import { Link } from 'react-router';
import { categoryPath, subcategoryPath } from '../../app/paths';
import { Breadcrumbs } from '../../ui/Breadcrumbs';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { Seo } from '../../ui/Seo';
import { shortCategoryName } from './categories';
import { useCategories } from './queries';

/**
 * Все категории (`PUB-02`, этап 4.1): корни карты и их подкатегории.
 * Плитки с числом брендов и товаров — этап 4.2 вместе с фасетами.
 */
export function CategoriesIndexPage() {
  const categories = useCategories();

  if (categories.isPending) {
    return <PageLoading />;
  }
  if (categories.error) {
    return <ErrorBox error={categories.error} />;
  }

  const nodes = categories.data ?? [];

  return (
    <div className="space-y-6">
      <Seo
        title="Все категории"
        description="Разделы витрины ARTIMA: одежда, аксессуары, дом и объекты, искусство и печать, коллекционное, кастом и персонализация."
        canonicalPath="/categories"
      />
      <Breadcrumbs items={[{ label: 'Главная', to: '/' }, { label: 'Все категории' }]} />
      <header>
        <p className="label-micro">Каталог</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
          Все категории
        </h1>
      </header>

      {nodes.length === 0 ? (
        <EmptyState>Категорий пока нет.</EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {nodes.map((node) => (
            <li key={node.id} className="rounded-card border border-line bg-paper p-5">
              <h2 className="font-display text-xl font-extrabold">
                <Link to={categoryPath(node.slug)} className="no-underline hover:underline">
                  {shortCategoryName(node)}
                </Link>
              </h2>
              {node.children.length > 0 ? (
                <ul className="mt-3 flex flex-col gap-1 text-sm">
                  {node.children.map((child) => (
                    <li key={child.id}>
                      <Link
                        to={subcategoryPath(node.slug, child.slug)}
                        className="text-muted no-underline hover:text-ink"
                      >
                        {child.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
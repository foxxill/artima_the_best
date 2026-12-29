import { Link, Navigate, useLocation, useParams } from 'react-router';
import { categoriesPath, categoryPath, subcategoryPath } from '../../app/paths';
import { Breadcrumbs, type BreadcrumbItem } from '../../ui/Breadcrumbs';
import { ErrorBox, PageLoading } from '../../ui/PageState';
import { SystemPage } from '../../ui/SystemPage';
import { CatalogPage } from './CatalogPage';
import { findCategory, findTopAncestor } from './categories';
import { useCategories } from './queries';

/**
 * Категория и подкатегория (`PUB-03`, `PUB-04`, этап 4.1): `/c/{category}` и
 * `/c/{category}/{sub}`. Канонический адрес всегда несёт корень в первом сегменте,
 * поэтому `/c/{slug-подкатегории}` и лишний сегмент заменяются редиректом.
 */
export function CategoryPage() {
  const { category = '', sub } = useParams<{ category: string; sub?: string }>();
  const location = useLocation();
  const categories = useCategories();

  if (categories.isPending) {
    return <PageLoading />;
  }
  if (categories.error) {
    return <ErrorBox error={categories.error} />;
  }

  const tree = categories.data ?? [];
  const node = findCategory(tree, sub ?? category);
  if (!node) {
    return (
      <SystemPage
        code="404"
        title="Категория не найдена"
        description="Такого раздела нет — возможно, его скрыли или переименовали."
      >
        <Link to={categoriesPath()}>Все категории →</Link>
      </SystemPage>
    );
  }

  const top = findTopAncestor(tree, node.slug) ?? node;
  const canonical =
    node.depth === 0 ? categoryPath(node.slug) : subcategoryPath(top.slug, node.slug);
  if (location.pathname !== canonical) {
    return <Navigate to={`${canonical}${location.search}`} replace />;
  }

  const crumbs: BreadcrumbItem[] =
    node.depth === 0
      ? [{ label: 'Все категории', to: categoriesPath() }, { label: node.name }]
      : [
          { label: 'Все категории', to: categoriesPath() },
          { label: top.name, to: categoryPath(top.slug) },
          { label: node.name },
        ];

  return (
    <div className="space-y-6">
      <Breadcrumbs items={crumbs} />
      <CatalogPage
        key={node.slug}
        category={top.slug}
        sub={node.depth > 0 ? node.slug : undefined}
        title={node.name}
        seoTitle={node.seoTitle}
        seoDescription={node.seoDescription ?? node.heroText}
      />
    </div>
  );
}
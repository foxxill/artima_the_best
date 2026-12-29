import { Link, Navigate, useLocation, useParams } from 'react-router';
import {
  brandPath,
  categoriesPath,
  productPath,
  productSimilarPath,
} from '../../app/paths';
import { parseSlugId } from '../../lib/slugId';
import { Breadcrumbs, type BreadcrumbItem } from '../../ui/Breadcrumbs';
import { EmptyState, ErrorBox, PageLoading, ProductGridLoading } from '../../ui/PageState';
import { Seo } from '../../ui/Seo';
import { SystemPage } from '../../ui/SystemPage';
import { ProductGrid } from '../catalog/ProductGrid';
import { useSimilarProducts } from '../search/queries';
import { ProductCardError } from './ProductCardError';
import { useProductCard } from './useProductCard';

/**
 * «Похожие» (`AI-04`, этап 4.1): `/p/{slug}-{id}/similar` — исходный товар и
 * подборка похожих по сохранённому вектору. Переключатели осей сходства — этап 5.2.
 */
export function SimilarPage() {
  const { slugAndId = '' } = useParams<{ slugAndId: string }>();
  const ref = parseSlugId(slugAndId);

  if (!ref) {
    return (
      <SystemPage
        code="404"
        title="Товар не найден"
        description="Адрес страницы похожих должен заканчиваться идентификатором товара."
      >
        <Link to={categoriesPath()}>Все категории →</Link>
      </SystemPage>
    );
  }

  return <SimilarView key={ref.id} productId={ref.id} />;
}

function SimilarView({ productId }: { readonly productId: string }) {
  const card = useProductCard({ productId });
  const similar = useSimilarProducts(card.data?.id ?? '');
  const location = useLocation();

  if (card.isPending) {
    return <PageLoading />;
  }
  if (card.error) {
    return <ProductCardError error={card.error} />;
  }

  const product = card.data;
  if (!product) {
    return null;
  }

  const canonical = productSimilarPath(product.slug, product.id);
  if (location.pathname !== canonical) {
    return <Navigate to={canonical} replace />;
  }

  const items = similar.data?.items ?? [];
  const crumbs: BreadcrumbItem[] = [
    { label: 'Все категории', to: categoriesPath() },
    { label: product.shop.name, to: brandPath(product.shop.slug) },
    { label: product.title, to: productPath(product.slug, product.id) },
    { label: 'Похожие' },
  ];

  return (
    <div className="space-y-8">
      {/* Производная выдача «похожих» — `noindex` с canonical на саму страницу (`SYSF-06`). */}
      <Seo
        title={`Похожее на «${product.title}»`}
        description={`Похожие товары на «${product.title}»: подобрано по форме, цвету, материалу и эстетике.`}
        image={product.imageUrls[0] ?? null}
        canonicalPath={canonical}
        noindex
      />
      <Breadcrumbs items={crumbs} />
      <header className="space-y-2">
        <p className="label-micro">Похожие товары</p>
        <h1 className="font-display text-3xl font-extrabold tracking-[-0.03em]">
          Похожее на «{product.title}»
        </h1>
        <p className="text-sm text-muted">
          Подобрано по форме, цвету, материалу и эстетике.{' '}
          <Link
            to={productPath(product.slug, product.id)}
            className="text-ink underline underline-offset-4"
          >
            Открыть товар →
          </Link>
        </p>
      </header>

      {similar.isPending ? <ProductGridLoading count={6} /> : null}
      {similar.error ? <ErrorBox error={similar.error} /> : null}
      {similar.data && items.length === 0 ? (
        <EmptyState>Похожих товаров пока нет.</EmptyState>
      ) : null}
      {items.length > 0 ? <ProductGrid items={items} /> : null}
    </div>
  );
}
import { Link } from 'react-router';
import type { BrandDirectoryItem } from '../../api/types';
import { brandPath, productPath } from '../../app/paths';
import { formatMinor } from '../../lib/money';
import { Badge } from '../../ui/Badge';

/**
 * Карточка бренда в директории (`PUB-07`) и «новых брендах» (`PUB-14`, этап 4.5):
 * обложка, лого, город, категории и мини-витрина работ. Значок проверки — `BRD-12`.
 */
export function BrandDirectoryCard({ item }: { readonly item: BrandDirectoryItem }) {
  const { shop } = item;
  return (
    <li>
      <article className="flex h-full flex-col overflow-hidden rounded-card border border-line bg-paper">
        <Link
          to={brandPath(shop.slug)}
          className="block no-underline hover:no-underline"
          aria-label={`Бренд ${shop.name}`}
        >
          <div className="h-32 w-full bg-line/30">
            {shop.coverUrl ? (
              <img
                src={shop.coverUrl}
                alt=""
                width={1200}
                height={400}
                className="h-full w-full object-cover"
                loading="lazy"
                decoding="async"
              />
            ) : null}
          </div>
        </Link>

        <div className="flex flex-1 flex-col gap-3 p-4">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full bg-line/40">
              {shop.logoUrl ? (
                <img
                  src={shop.logoUrl}
                  alt={shop.name}
                  width={96}
                  height={96}
                  className="h-full w-full object-cover"
                  loading="lazy"
                  decoding="async"
                />
              ) : null}
            </div>
            <div className="min-w-0">
              <p className="font-medium text-ink">
                <Link to={brandPath(shop.slug)} className="no-underline hover:underline">
                  {shop.name}
                </Link>
              </p>
              <p className="text-sm text-muted">
                {shop.specialization ?? shop.city ?? 'Бренд ARTIMA'}
              </p>
            </div>
          </div>

          {item.verified || item.isNew ? (
            <div className="flex flex-wrap gap-1">
              {item.verified ? <Badge tone="outline">Бренд проверен ARTIMA</Badge> : null}
              {item.isNew ? <Badge tone="signal">Новый бренд</Badge> : null}
            </div>
          ) : null}

          {item.categories.length > 0 ? (
            <p className="text-xs text-muted">
              {item.categories.map((category) => category.name).join(' · ')}
            </p>
          ) : null}

          {item.showcase.length > 0 ? (
            <ul className="mt-auto grid grid-cols-3 gap-2">
              {item.showcase.map((product) => (
                <li key={product.id}>
                  <Link
                    to={productPath(product.slug, product.id)}
                    className="block no-underline hover:no-underline"
                  >
                    <div className="aspect-square overflow-hidden rounded-card bg-card">
                      {product.imageUrl ? (
                        <img
                          src={product.imageUrl}
                          alt={product.title}
                          width={400}
                          height={400}
                          className="h-full w-full object-cover"
                          loading="lazy"
                          decoding="async"
                        />
                      ) : null}
                    </div>
                    <p className="mt-1 truncate text-[11px] text-muted">
                      {formatMinor(product.priceFromMinor)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </article>
    </li>
  );
}

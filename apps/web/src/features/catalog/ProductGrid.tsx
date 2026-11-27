import { Link } from 'react-router';
import type { ProductCategoryRef } from '../../api/types';
import { isNewProduct } from '../../lib/date';
import { formatMinor } from '../../lib/money';
import { Badge } from '../../ui/Badge';

/**
 * Минимальный набор полей карточки: и листинг каталога, и выдача поиска
 * (`SearchItem`) подходят без приведения типов.
 */
export interface ProductGridItem {
  readonly id: string;
  readonly shopSlug: string;
  readonly slug: string;
  readonly title: string;
  readonly shopName: string;
  readonly priceFromMinor: number;
  readonly imageUrls: readonly string[];
  readonly publishedAt?: string | null;
  readonly leadTimeDays?: number | null;
  readonly tags?: readonly string[];
  readonly category?: ProductCategoryRef;
}

export function ProductGrid({ items }: { items: readonly ProductGridItem[] }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-3 xl:grid-cols-4">
      {items.map((item) => (
        <ProductCard key={item.id} item={item} />
      ))}
    </ul>
  );
}

function ProductCard({ item }: { item: ProductGridItem }) {
  const tags = new Set((item.tags ?? []).map((tag) => tag.toLowerCase()));
  const limited = tags.has('лимит') || tags.has('limited');
  const custom = tags.has('кастом') || tags.has('custom');
  const madeToOrder = item.leadTimeDays !== null && item.leadTimeDays !== undefined;
  const fresh = isNewProduct(item.publishedAt ?? null);
  const [cover, second] = item.imageUrls;

  return (
    <li className="group">
      <Link
        to={`/shops/${item.shopSlug}/products/${item.slug}`}
        className="block no-underline hover:no-underline"
      >
        <div className="relative aspect-[4/5] overflow-hidden bg-line/40">
          {cover ? (
            <>
              <img
                src={cover}
                alt={item.title}
                loading="lazy"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
              {second ? (
                <img
                  src={second}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                />
              ) : null}
            </>
          ) : (
            <div className="flex h-full items-center justify-center label-micro">без фото</div>
          )}

          {fresh || limited || custom ? (
            <div className="absolute left-2 top-2 flex max-w-[calc(100%-1rem)] flex-wrap gap-1">
              {fresh ? <Badge tone="accent">NEW</Badge> : null}
              {limited ? <Badge>лимит</Badge> : null}
              {custom ? <Badge>кастом</Badge> : null}
            </div>
          ) : null}

          <span className="pointer-events-none absolute bottom-2 right-2 translate-y-1 bg-ink px-2 py-1 text-[10px] uppercase tracking-[0.14em] text-paper opacity-0 transition group-hover:translate-y-0 group-hover:opacity-100">
            Смотреть →
          </span>
        </div>

        <div className="space-y-1 pt-3">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-sm font-medium leading-snug">{item.title}</h3>
            <span className="shrink-0 text-sm font-semibold tabular-nums">
              {formatMinor(item.priceFromMinor)}
            </span>
          </div>
          <p className="label-micro">{item.shopName}</p>
          <div className="flex items-center justify-between gap-2 text-xs text-muted">
            <span className="truncate">{item.category?.name ?? ''}</span>
            {madeToOrder ? (
              <span className="shrink-0">
                под заказ{item.leadTimeDays ? ` · ${String(item.leadTimeDays)} дн.` : ''}
              </span>
            ) : null}
          </div>
        </div>
      </Link>
    </li>
  );
}

import { Link } from 'react-router';
import type {
  AvailabilityMode,
  ProductCategoryRef,
  ProductEditorialBadge,
} from '../../api/types';
import { productPath } from '../../app/paths';
import { isNewProduct } from '../../lib/date';
import { formatMinor } from '../../lib/money';
import { Badge } from '../../ui/Badge';
import { FavoriteButton } from '../community/FavoriteButton';
import { listingAvailabilityBadge } from '../seller/availability';
import { QuickAddButton } from './QuickAddButton';

/**
 * Минимальный набор полей плитки: и листинг каталога, и выдача поиска
 * (`SearchItem`), и рекомендации подходят без приведения типов.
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
  /** Режим наличия (этап 2.1): у поиска и рекомендаций поля нет. */
  readonly availabilityMode?: AvailabilityMode;
  readonly productionDaysMin?: number | null;
  readonly productionDaysMax?: number | null;
  /** Метка «Выбор редакции» (`CAT-08`, этап 4.5): у поиска и рекомендаций поля нет. */
  readonly editorialLabel?: ProductEditorialBadge | null;
}

/** Плитка товара по макету: фото на подложке `card`, название, бренд, цена, «В корзину». */
export function ProductTile({ item }: { readonly item: ProductGridItem }) {
  const tags = new Set((item.tags ?? []).map((tag) => tag.toLowerCase()));
  const limited = tags.has('лимит') || tags.has('limited');
  const custom = tags.has('кастом') || tags.has('custom');
  const availability = listingAvailabilityBadge(item);
  const fresh = isNewProduct(item.publishedAt ?? null);
  // Метка «Выбор редакции» (`CAT-08`, этап 4.5): не продаётся и на ранжирование не влияет.
  const editorsChoice = Boolean(item.editorialLabel);
  const [cover, second] = item.imageUrls;

  return (
    <li className="group relative flex flex-col">
      <Link
        to={productPath(item.slug, item.id)}
        className="block no-underline hover:no-underline"
      >
        <div className="relative aspect-square overflow-hidden rounded-card bg-card">
          {cover ? (
            <>
              <img
                src={cover}
                alt={item.title}
                width={800}
                height={800}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
              {second ? (
                <img
                  src={second}
                  alt=""
                  aria-hidden="true"
                  width={800}
                  height={800}
                  loading="lazy"
                  className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                />
              ) : null}
            </>
          ) : (
            <div className="flex h-full items-center justify-center text-[11px] font-semibold uppercase tracking-[0.2em] text-ink/70">
              без фото
            </div>
          )}

          {fresh || limited || custom || editorsChoice ? (
            <div className="absolute left-2 top-2 flex max-w-[calc(100%-1rem)] flex-wrap gap-1">
              {editorsChoice ? <Badge tone="ink">Выбор редакции</Badge> : null}
              {fresh ? <Badge tone="signal">NEW</Badge> : null}
              {limited ? <Badge>лимит</Badge> : null}
              {custom ? <Badge>кастом</Badge> : null}
            </div>
          ) : null}
        </div>

        <h3 className="mt-3 text-sm font-bold leading-snug">{item.title}</h3>
        <p className="mt-0.5 text-xs text-muted">{item.shopName}</p>
        <div className="mt-1 flex items-baseline justify-between gap-2">
          <span className="text-sm font-extrabold tabular-nums">
            {formatMinor(item.priceFromMinor)}
          </span>
          {availability ? (
            <span className="text-[11px] text-muted">{availability}</span>
          ) : null}
        </div>
      </Link>

      {/* Сердечко сосед `<Link>`, а не вложено в него: кнопка внутри ссылки невалидна. */}
      <FavoriteButton productId={item.id} className="absolute right-2 top-2 z-10" />

      <div className="mt-auto pt-3">
        <QuickAddButton shopSlug={item.shopSlug} productSlug={item.slug} />
      </div>
    </li>
  );
}

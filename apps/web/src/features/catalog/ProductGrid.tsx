import { Link } from 'react-router';
import { formatMinor } from '../../lib/money';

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
}

export function ProductGrid({ items }: { items: readonly ProductGridItem[] }) {
  return (
    <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => (
        <li
          key={item.id}
          className="overflow-hidden rounded-xl border border-stone-200 bg-white transition hover:shadow-md"
        >
          <Link
            to={`/shops/${item.shopSlug}/products/${item.slug}`}
            className="block no-underline"
          >
            <div className="aspect-square bg-stone-100">
              {item.imageUrls[0] ? (
                <img
                  src={item.imageUrls[0]}
                  alt={item.title}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-stone-400">
                  Без фото
                </div>
              )}
            </div>
            <div className="space-y-1 p-4">
              <h3 className="font-medium text-stone-900">{item.title}</h3>
              <p className="text-sm text-stone-500">{item.shopName}</p>
              <p className="font-semibold text-stone-900">{formatMinor(item.priceFromMinor)}</p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

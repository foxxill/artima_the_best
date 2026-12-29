import { useState } from 'react';
import {
  clearRecentlyViewed,
  readRecentlyViewed,
  type RecentlyViewedItem,
} from '../../lib/recentlyViewed';
import { Button } from '../../ui/Button';
import { ProductGrid } from '../catalog/ProductGrid';

/**
 * «Недавно просмотренные» (`NAV-10`, P1, этап 4.6): история хранится только в браузере
 * (`localStorage`), очищается одной кнопкой и не уходит на сервер.
 */
export function RecentlyViewed() {
  const [items, setItems] = useState<readonly RecentlyViewedItem[]>(() => readRecentlyViewed());

  if (items.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="home-recently-viewed-title" className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="home-recently-viewed-title"
            className="font-display text-4xl font-extrabold uppercase leading-[0.9] tracking-[-0.03em]"
          >
            ВЫ СМОТРЕЛИ
          </h2>
          <p className="mt-2 text-sm text-muted">История хранится только в вашем браузере.</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            clearRecentlyViewed();
            setItems([]);
          }}
        >
          Очистить историю
        </Button>
      </div>
      <ProductGrid items={items} />
    </section>
  );
}

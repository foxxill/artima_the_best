import { Link } from 'react-router';
import type { BrandDirectoryItem } from '../../api/types';
import { buttonClass } from '../../ui/Button';
import { ArrowRightIcon } from '../../ui/icons';
import { BrandDirectoryCard } from '../shop/BrandDirectoryCard';

/**
 * «NEW NAMES» на главной (`PUB-01`, `PUB-14`, этап 4.6): новые бренды за 90 дней.
 * Пустой список блок не рисует — главная остаётся наполненной остальными секциями.
 */
export function NewBrandsBlock({ items }: { readonly items: readonly BrandDirectoryItem[] }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="home-new-brands-title"
      className="grid gap-8 lg:grid-cols-[220px_1fr]"
    >
      <header className="flex flex-col">
        <h2
          id="home-new-brands-title"
          className="font-display text-4xl font-extrabold uppercase leading-[0.9] tracking-[-0.03em]"
        >
          NEW NAMES
        </h2>
        <p className="mt-3 text-sm font-bold">Новые бренды</p>
        <Link to="/new-brands" className={buttonClass('arrow', 'sm', 'mt-6 lg:mt-12')}>
          Все новые бренды
          <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </header>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <BrandDirectoryCard key={item.shop.id} item={item} />
        ))}
      </ul>
    </section>
  );
}

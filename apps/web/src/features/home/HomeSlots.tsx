import { Link } from 'react-router';
import type {
  CollectionSummary,
  HomeSlot,
  ProductListItem,
  PublicShop,
} from '../../api/types';
import { brandPath, categoryPath, collectionPath } from '../../app/paths';
import { buttonClass } from '../../ui/Button';
import { ArrowRightIcon } from '../../ui/icons';
import { ProductGrid } from '../catalog/ProductGrid';

/**
 * Слоты главной (`PUB-01`, `ADM-27`, этап 4.6): блоки идут в порядке, заданном в
 * админке. Пустой слот не ломает страницу — недоступный объект просто не приходит
 * в выдаче `GET /api/home`.
 */
export function HomeSlots({ slots }: { readonly slots: readonly HomeSlot[] }) {
  return (
    <>
      {slots.map((slot) => (
        <HomeSlotBlock key={slot.id} slot={slot} />
      ))}
    </>
  );
}

function HomeSlotBlock({ slot }: { readonly slot: HomeSlot }) {
  switch (slot.target.type) {
    case 'COLLECTION':
      return <CollectionSlot slot={slot} collection={slot.target.collection} />;
    case 'PRODUCT':
      return <ProductSlot slot={slot} product={slot.target.product} />;
    case 'BRAND':
      return <BrandSlot slot={slot} brand={slot.target.brand} />;
    case 'CATEGORY':
      return <CategorySlot slot={slot} category={slot.target.category} />;
  }
}

function slotHeadingId(slot: HomeSlot): string {
  return `home-slot-${slot.id}`;
}

function CollectionSlot({
  slot,
  collection,
}: {
  readonly slot: HomeSlot;
  readonly collection: CollectionSummary;
}) {
  return (
    <section
      aria-labelledby={slotHeadingId(slot)}
      className="grid gap-8 lg:grid-cols-[220px_1fr]"
    >
      <header className="flex flex-col">
        <p className="label-micro">ARTIMA SELECTS</p>
        <h2
          id={slotHeadingId(slot)}
          className="mt-2 font-display text-4xl font-extrabold uppercase leading-[0.9] tracking-[-0.03em]"
        >
          {slot.title ?? collection.title}
        </h2>
        {collection.description ? (
          <p className="mt-3 text-sm font-bold">{collection.description}</p>
        ) : null}
        <Link
          to={collectionPath(collection.slug)}
          className={buttonClass('arrow', 'sm', 'mt-6 lg:mt-12')}
        >
          Смотреть подборку
          <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </header>
      <Link
        to={collectionPath(collection.slug)}
        className="block overflow-hidden rounded-card bg-card no-underline hover:no-underline"
      >
        <span className="block aspect-[16/9] w-full">
          {collection.coverUrl ? (
            <img
              src={collection.coverUrl}
              alt=""
              aria-hidden="true"
              width={1200}
              height={675}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          ) : null}
        </span>
      </Link>
    </section>
  );
}

function ProductSlot({
  slot,
  product,
}: {
  readonly slot: HomeSlot;
  readonly product: ProductListItem;
}) {
  return (
    <section
      aria-labelledby={slotHeadingId(slot)}
      className="grid gap-8 lg:grid-cols-[220px_1fr]"
    >
      <header className="flex flex-col">
        <p className="label-micro">Товар редакции</p>
        <h2
          id={slotHeadingId(slot)}
          className="mt-2 font-display text-4xl font-extrabold uppercase leading-[0.9] tracking-[-0.03em]"
        >
          {slot.title ?? 'Товар недели'}
        </h2>
      </header>
      <ProductGrid items={[product]} className="grid max-w-xs grid-cols-1" />
    </section>
  );
}

function BrandSlot({
  slot,
  brand,
}: {
  readonly slot: HomeSlot;
  readonly brand: PublicShop;
}) {
  return (
    <section
      aria-labelledby={slotHeadingId(slot)}
      className="grid gap-8 lg:grid-cols-[220px_1fr]"
    >
      <header className="flex flex-col">
        <p className="label-micro">Бренд</p>
        <h2
          id={slotHeadingId(slot)}
          className="mt-2 font-display text-4xl font-extrabold uppercase leading-[0.9] tracking-[-0.03em]"
        >
          {slot.title ?? brand.name}
        </h2>
        <Link to={brandPath(brand.slug)} className={buttonClass('arrow', 'sm', 'mt-6 lg:mt-12')}>
          В Brand Space
          <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </header>
      <Link
        to={brandPath(brand.slug)}
        className="flex items-center gap-4 rounded-card border border-line bg-paper p-4 no-underline hover:border-ink/40 hover:no-underline"
      >
        <span className="h-16 w-16 shrink-0 overflow-hidden rounded-full bg-line/40">
          {brand.logoUrl ? (
            <img
              src={brand.logoUrl}
              alt=""
              aria-hidden="true"
              width={128}
              height={128}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover"
            />
          ) : null}
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-bold">{brand.name}</span>
          <span className="block text-xs text-muted">
            {brand.specialization ?? brand.city ?? 'Бренд ARTIMA'}
          </span>
        </span>
      </Link>
    </section>
  );
}

function CategorySlot({
  slot,
  category,
}: {
  readonly slot: HomeSlot;
  readonly category: { readonly slug: string; readonly name: string };
}) {
  return (
    <section
      aria-labelledby={slotHeadingId(slot)}
      className="grid gap-8 lg:grid-cols-[220px_1fr]"
    >
      <header className="flex flex-col">
        <p className="label-micro">Раздел</p>
        <h2
          id={slotHeadingId(slot)}
          className="mt-2 font-display text-4xl font-extrabold uppercase leading-[0.9] tracking-[-0.03em]"
        >
          {slot.title ?? category.name}
        </h2>
      </header>
      <Link
        to={categoryPath(category.slug)}
        className="flex items-center justify-between gap-4 rounded-card border border-line bg-paper p-6 no-underline hover:border-ink hover:no-underline"
      >
        <span className="text-lg font-bold">{category.name}</span>
        <ArrowRightIcon className="h-5 w-5" />
      </Link>
    </section>
  );
}

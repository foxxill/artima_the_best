import { Link } from 'react-router';
import { buttonClass } from '../../ui/Button';
import { ArrowRightIcon } from '../../ui/icons';
import { COLLECTION_TAGS } from '../catalog/CollectionChips';

/**
 * Два баннера как в макете: тёмный — редакционные подборки по тегам-коллекциям,
 * лаймовый — приглашение авторам (единственное место, где лайм используется).
 * Фото — плейсхолдеры из `public/design/` (см. `CREDITS.md`).
 */
export function PromoBanners() {
  return (
    <section aria-label="Подборки и авторам" className="grid gap-4 lg:grid-cols-2">
      <div className="relative flex min-h-[260px] flex-col justify-between overflow-hidden rounded-card bg-ink p-8 text-paper">
        <img
          src="/design/banner-selects.jpg"
          alt=""
          aria-hidden="true"
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover opacity-70 grayscale"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-ink via-ink/85 to-ink/30"
        />
        <div className="relative">
          <h2 className="font-display text-4xl font-extrabold uppercase leading-[0.9] tracking-[-0.03em]">
            ARTIMA <br />
            SELECTS
          </h2>
          <p className="mt-3 text-sm font-bold">
            Подборки: лимитированные серии, ручная работа, кастом.
          </p>
        </div>
        <ul className="relative mt-6 flex flex-wrap gap-2">
          {COLLECTION_TAGS.map(({ tag, label }) => (
            <li key={tag}>
              <Link
                to={`/catalog?tags=${encodeURIComponent(tag)}`}
                className="inline-flex rounded-full border border-paper/40 px-3 py-1 text-xs font-bold text-paper no-underline hover:border-paper hover:no-underline"
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="relative flex min-h-[260px] flex-col items-start justify-between overflow-hidden rounded-card bg-lime p-8 text-ink">
        <div
          aria-hidden="true"
          className="absolute -bottom-24 -right-16 h-72 w-72 rounded-full bg-ink/10"
        />
        <img
          src="/design/banner-join-chair.jpg"
          alt=""
          aria-hidden="true"
          loading="lazy"
          className="pointer-events-none absolute bottom-0 right-0 hidden h-[88%] w-[42%] rounded-tl-card object-cover object-center sm:block"
        />
        <div className="relative max-w-[62%]">
          <h2 className="font-display text-4xl font-extrabold uppercase leading-[0.9] tracking-[-0.03em]">
            JOIN ARTIMA
          </h2>
          <p className="mt-3 text-sm font-bold">
            Приводите свой бренд
            <br />
            на маркетплейс.
          </p>
        </div>
        <Link to="/seller" className={buttonClass('primary', 'md', 'relative mt-6')}>
          Стать автором
          <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
    </section>
  );
}

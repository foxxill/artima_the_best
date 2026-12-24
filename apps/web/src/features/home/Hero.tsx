import { Link } from 'react-router';
import { buttonClass } from '../../ui/Button';
import { ArrowRightIcon } from '../../ui/icons';
import { useProductList } from '../catalog/queries';

const TICKER = [
  'ручная работа',
  'малые серии',
  'авторский дизайн',
  'кастомизация',
  'истории авторов',
];

/**
 * Hero главной: слоган NOT FOR EVERYONE. — бренд-константа (§1 спецификации).
 * Медиа-блок — графическая композиция (красная форма + обложки свежих товаров):
 * собственных фото-ассетов в репозитории нет.
 */
export function Hero() {
  const featured = useProductList({ inStock: false, sort: 'new' });
  const covers = (featured.data?.pages[0]?.items ?? [])
    .slice(0, 2)
    .map((item) => item.imageUrls[0])
    .filter((url): url is string => Boolean(url));

  return (
    <section className="border-b border-line pb-10">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.15fr] lg:items-center">
        <div>
          <p className="label-micro">маркетплейс независимого дизайна</p>
          <h1 className="mt-4 font-display text-[clamp(3rem,6.5vw,5.25rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.04em]">
            NOT FOR <br />
            EVERYONE<span className="text-signal">.</span>
          </h1>
          <p className="mt-6 text-xl font-bold leading-tight">
            Independent design.
            <br />
            Individual identity.
          </p>
          <Link to="/catalog" className={buttonClass('primary', 'md', 'mt-8')}>
            Смотреть каталог
            <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </div>

        <div className="relative aspect-[16/10] overflow-hidden rounded-card bg-card">
          <div
            aria-hidden="true"
            className="absolute -right-20 -top-28 h-[140%] w-[64%] rounded-[50%] bg-signal"
          />
          {covers.length > 0 ? (
            <div className="absolute inset-0 flex items-end justify-center gap-4 p-6 sm:p-10">
              {covers.map((cover, index) => (
                <img
                  key={cover}
                  src={cover}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  className={`aspect-square w-[38%] rounded-card object-cover shadow-[0_18px_40px_rgba(17,17,16,0.22)] ${
                    index === 1 ? 'translate-y-3' : '-translate-y-2'
                  }`}
                />
              ))}
            </div>
          ) : (
            <span
              aria-hidden="true"
              className="absolute inset-0 grid place-items-center font-display text-5xl font-extrabold uppercase tracking-[-0.04em] text-ink/10"
            >
              ARTIMA
            </span>
          )}
        </div>
      </div>

      <div className="mt-10 overflow-hidden border-y border-line py-2">
        <div className="flex w-max animate-marquee">
          {[0, 1].map((half) => (
            <div
              key={half}
              aria-hidden={half === 1 ? true : undefined}
              className="flex shrink-0 gap-6 pr-6 text-[11px] uppercase tracking-[0.2em] text-muted"
            >
              {TICKER.map((word) => (
                <span key={`${String(half)}-${word}`} className="whitespace-nowrap">
                  {word} <span className="text-signal">·</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

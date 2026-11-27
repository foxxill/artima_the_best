import { Link } from 'react-router';

const CRITERIA = [
  'ручная работа и малые серии',
  'авторский дизайн',
  'нестандартность',
  'история автора',
  'возможность кастомизации',
];

const TICKER = [
  'ручная работа',
  'малые серии',
  'авторский дизайн',
  'кастомизация',
  'истории авторов',
];

/** Манифест на главной: показывается только в дефолтном каталоге, без поиска и фильтров. */
export function CatalogHero() {
  return (
    <section className="border-b border-line pb-8">
      <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr] lg:items-end">
        <div>
          <p className="label-micro">artima* — отобранная витрина</p>
          <h1 className="mt-3 font-display text-[clamp(2.5rem,7vw,5.5rem)] font-semibold leading-[0.95] tracking-tight">
            Вещи с
            <br />
            <span className="bg-accent px-2">характером.</span>
          </h1>
          <p className="mt-5 max-w-xl text-sm leading-6 text-muted">
            Одежда, аксессуары, дом и коллекционное от авторов. Не масс-маркет — то, что цепляет.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="#catalog"
              className="bg-ink px-5 py-2.5 text-sm font-medium text-paper no-underline hover:bg-ink/90"
            >
              Смотреть новое
            </a>
            <Link
              to="/seller"
              className="border border-ink px-5 py-2.5 text-sm font-medium no-underline hover:bg-ink hover:text-paper"
            >
              Стать автором
            </Link>
          </div>
        </div>

        <div className="border border-line p-4">
          <p className="label-micro">Критерии отбора</p>
          <ol className="mt-3 space-y-2 text-sm">
            {CRITERIA.map((criterion, index) => (
              <li key={criterion} className="flex gap-3">
                <span className="text-xs tabular-nums text-muted">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span>{criterion}</span>
              </li>
            ))}
          </ol>
          <p className="mt-4 border-t border-line pt-3 text-xs leading-5 text-muted">
            Товар проходит, если совпадает хотя бы две пункта. Скучное — не проходит.
          </p>
        </div>
      </div>

      <div className="mt-8 overflow-hidden border-y border-line py-2">
        <div className="flex w-max animate-marquee">
          {[0, 1].map((half) => (
            <div
              key={half}
              aria-hidden={half === 1 ? true : undefined}
              className="flex shrink-0 gap-6 pr-6 text-[11px] uppercase tracking-[0.2em] text-muted"
            >
              {TICKER.map((word) => (
                <span key={`${String(half)}-${word}`} className="whitespace-nowrap">
                  {word} <span className="text-ink">·</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

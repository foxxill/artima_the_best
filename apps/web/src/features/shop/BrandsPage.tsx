import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { listBrandDirectory } from '../../api/brands';
import type { BrandDirectoryItem } from '../../api/types';
import { EmptyState, ErrorBox, PageLoading } from '../../ui/PageState';
import { Seo } from '../../ui/Seo';
import { BrandDirectoryCard } from './BrandDirectoryCard';

/**
 * Директория брендов (`PUB-07`, `CAT-15`, этап 4.5): A–Z, фильтры по категории,
 * городу и «новым», поиск по названию. Фильтры живут в адресе — ссылка воспроизводима.
 */
export function BrandsPage() {
  const [params, setParams] = useSearchParams();
  const category = params.get('category') ?? '';
  const city = params.get('city') ?? '';
  const newOnly = params.get('new') === 'true';
  const q = params.get('q') ?? '';

  const directory = useQuery({
    queryKey: ['brand-directory', { category, city, newOnly, q }],
    queryFn: () =>
      listBrandDirectory({
        ...(category ? { category } : {}),
        ...(city ? { city } : {}),
        ...(q ? { q } : {}),
        newOnly,
      }),
  });

  function update(key: string, value: string): void {
    const next = new URLSearchParams(params);
    if (value.length === 0) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    setParams(next);
  }

  if (directory.isPending) {
    return <PageLoading />;
  }
  if (directory.error) {
    return <ErrorBox error={directory.error} />;
  }

  const { items, total, facets } = directory.data;
  const groups = groupByLetter(items);

  return (
    <section className="space-y-6">
      {/* Фильтры директории — низкоценные дубли: `noindex` (`SYSF-06`, этап 4.7). */}
      <Seo
        title="Бренды ARTIMA"
        description="Директория независимых брендов ARTIMA: мастерские, прошедшие допуск, — по алфавиту, с фильтрами по категории и городу."
        canonicalPath="/brands"
        noindex={category !== '' || city !== '' || newOnly || q !== ''}
      />
      <div>
        <p className="label-micro">Бренды</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold tracking-[-0.03em]">
          Бренды ARTIMA
        </h1>
        <p className="mt-2 text-sm text-muted">
          Независимые мастерские, прошедшие допуск. Бренды — по алфавиту, работы — из свежих
          публикаций.
        </p>
      </div>

      <form
        className="flex flex-wrap items-end gap-3 rounded-card border border-line bg-paper p-4 text-sm"
        onSubmit={(event) => event.preventDefault()}
      >
        <label className="flex min-w-56 flex-1 flex-col gap-1">
          <span className="label-micro">Поиск по названию</span>
          <input
            value={q}
            onChange={(event) => update('q', event.target.value)}
            placeholder="Например, керамика"
            className="rounded-card border border-line px-3 py-2"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="label-micro">Категория</span>
          <select
            value={category}
            onChange={(event) => update('category', event.target.value)}
            className="rounded-card border border-line px-3 py-2"
          >
            <option value="">Все категории</option>
            {facets.categories.map((option) => (
              <option key={option.slug} value={option.slug}>
                {option.name} ({option.count})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="label-micro">Город</span>
          <select
            value={city}
            onChange={(event) => update('city', event.target.value)}
            className="rounded-card border border-line px-3 py-2"
          >
            <option value="">Все города</option>
            {facets.cities.map((option) => (
              <option key={option.city} value={option.city}>
                {option.city} ({option.count})
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2">
          <input
            type="checkbox"
            checked={newOnly}
            onChange={(event) => update('new', event.target.checked ? 'true' : '')}
          />
          только новые
        </label>
      </form>

      <p aria-live="polite" className="text-xs tabular-nums text-muted">
        Брендов: {total}
      </p>

      {items.length === 0 ? (
        <EmptyState>По этим фильтрам брендов нет — попробуйте снять часть условий.</EmptyState>
      ) : (
        <div className="space-y-8">
          {groups.map((group) => (
            <section key={group.letter} aria-label={`Бренды на «${group.letter}»`}>
              <h2 className="border-b border-line pb-2 font-display text-xl font-extrabold uppercase tracking-[-0.02em]">
                {group.letter}
              </h2>
              <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {group.items.map((item) => (
                  <BrandDirectoryCard key={item.shop.id} item={item} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}

/** Группы A–Z: буква — первая буква названия бренда в верхнем регистре. */
function groupByLetter(
  items: readonly BrandDirectoryItem[],
): { letter: string; items: BrandDirectoryItem[] }[] {
  const groups = new Map<string, BrandDirectoryItem[]>();
  for (const item of items) {
    const letter = item.shop.name.trim().charAt(0).toUpperCase() || '#';
    const list = groups.get(letter) ?? [];
    list.push(item);
    groups.set(letter, list);
  }
  return [...groups.entries()]
    .map(([letter, list]) => ({ letter, items: list }))
    .sort((left, right) => left.letter.localeCompare(right.letter, 'ru'));
}

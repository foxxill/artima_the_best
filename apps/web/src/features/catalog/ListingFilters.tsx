import type { FormEvent } from 'react';
import type { AvailabilityMode, ListingFacets } from '../../api/types';
import { parseRubles } from '../../lib/money';
import {
  AVAILABILITY_LABELS,
  AVAILABILITY_MODES,
  LEAD_DAYS_OPTIONS,
  leadDaysLabel,
} from './listing-filters';

/** Значения панели фильтров: то же, что в адресе листинга (`CAT-01`). */
export interface ListingFilterValues {
  readonly minRub: string;
  readonly maxRub: string;
  readonly availability: readonly AvailabilityMode[];
  readonly brand: string;
  readonly city: string;
  readonly maxLeadDays: number | undefined;
  readonly attributes: Readonly<Record<string, readonly string[]>>;
}

interface ListingFiltersProps {
  readonly facets?: ListingFacets;
  readonly value: ListingFilterValues;
  readonly activeCount: number;
  readonly onApply: (values: ListingFilterValues) => void;
  readonly onReset: () => void;
}

/**
 * Панель фильтров листинга (`CAT-02`, `CAT-03`, `CAT-05`): нативные поля формы —
 * клавиатура и скринридеры работают без дополнительной логики. Счётчики берутся
 * из фасетов сервера, поэтому цифры совпадают с сеткой.
 */
export function ListingFilters({
  facets,
  value,
  activeCount,
  onApply,
  onReset,
}: ListingFiltersProps) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const minRub = String(data.get('minRub') ?? '').trim();
    const maxRub = String(data.get('maxRub') ?? '').trim();
    const maxLeadDaysRaw = String(data.get('maxLeadDays') ?? '');
    const attributes: Record<string, string[]> = {};
    for (const [key, raw] of data.entries()) {
      const match = /^attr\[(.+)\]$/.exec(key);
      if (match) {
        const code = match[1] as string;
        attributes[code] = [...(attributes[code] ?? []), String(raw)];
      }
    }
    onApply({
      minRub: parseRubles(minRub) !== null ? minRub : '',
      maxRub: parseRubles(maxRub) !== null ? maxRub : '',
      availability: data.getAll('availability').map(String) as AvailabilityMode[],
      brand: String(data.get('brand') ?? ''),
      city: String(data.get('city') ?? ''),
      maxLeadDays: maxLeadDaysRaw.length > 0 ? Number(maxLeadDaysRaw) : undefined,
      attributes,
    });
  }

  const modes = AVAILABILITY_MODES.filter(
    (mode) =>
      value.availability.includes(mode) ||
      !facets ||
      facets.availability.some((facet) => facet.mode === mode),
  );
  const modeCount = (mode: AvailabilityMode): number | undefined =>
    facets?.availability.find((facet) => facet.mode === mode)?.count;
  const leadCount = (maxDays: number): number | undefined =>
    facets?.leadDays.find((facet) => facet.maxDays === maxDays)?.count;
  const brands = facets?.brands ?? [];
  const cities = facets?.cities ?? [];
  const attributes = facets?.attributes ?? [];

  return (
    <details open className="border-y border-line">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3 [&::-webkit-details-marker]:hidden">
        <span className="label-micro">
          Фильтры{activeCount > 0 ? ` · ${String(activeCount)}` : ''}
        </span>
        <span className="text-xs text-muted">Цена, наличие, бренд, город, характеристики</span>
      </summary>

      <form
        key={JSON.stringify(value)}
        onSubmit={submit}
        aria-label="Фильтры листинга"
        className="grid gap-6 pb-5 sm:grid-cols-2 lg:grid-cols-3"
      >
        <fieldset className="space-y-2">
          <legend className="label-micro">Цена, ₽</legend>
          <div className="flex items-center gap-2">
            <input
              name="minRub"
              aria-label="Цена от, ₽"
              defaultValue={value.minRub}
              inputMode="decimal"
              placeholder="от"
              className="w-full border-0 border-b border-line bg-transparent px-0 py-1 text-sm focus:border-ink focus:outline-none"
            />
            <span aria-hidden="true" className="text-muted">
              —
            </span>
            <input
              name="maxRub"
              aria-label="Цена до, ₽"
              defaultValue={value.maxRub}
              inputMode="decimal"
              placeholder="до"
              className="w-full border-0 border-b border-line bg-transparent px-0 py-1 text-sm focus:border-ink focus:outline-none"
            />
          </div>
        </fieldset>

        <fieldset className="space-y-1.5">
          <legend className="label-micro">Наличие</legend>
          {modes.map((mode) => (
            <label key={mode} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="availability"
                value={mode}
                defaultChecked={value.availability.includes(mode)}
                className="accent-ink"
              />
              <span>{AVAILABILITY_LABELS[mode]}</span>
              {modeCount(mode) !== undefined ? (
                <span className="text-xs tabular-nums text-muted">{modeCount(mode)}</span>
              ) : null}
            </label>
          ))}
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="label-micro">Срок отправки</legend>
          <select
            name="maxLeadDays"
            aria-label="Срок отправки"
            defaultValue={value.maxLeadDays === undefined ? '' : String(value.maxLeadDays)}
            className="w-full border border-line bg-paper px-2 py-1.5 text-sm focus:border-ink focus:outline-none"
          >
            <option value="">Любой срок</option>
            {LEAD_DAYS_OPTIONS.map((option) => (
              <option key={option.maxDays} value={String(option.maxDays)}>
                {option.label}
                {leadCount(option.maxDays) !== undefined
                  ? ` · ${String(leadCount(option.maxDays))}`
                  : ''}
              </option>
            ))}
            {value.maxLeadDays !== undefined &&
            !LEAD_DAYS_OPTIONS.some((option) => option.maxDays === value.maxLeadDays) ? (
              <option value={String(value.maxLeadDays)}>{leadDaysLabel(value.maxLeadDays)}</option>
            ) : null}
          </select>

          <label className="block text-sm">
            <span className="label-micro">Бренд</span>
            <select
              name="brand"
              defaultValue={value.brand}
              className="mt-1 w-full border border-line bg-paper px-2 py-1.5 text-sm focus:border-ink focus:outline-none"
            >
              <option value="">Все бренды</option>
              {brands.map((brand) => (
                <option key={brand.slug} value={brand.slug}>
                  {brand.name} · {brand.count}
                </option>
              ))}
              {value.brand && !brands.some((brand) => brand.slug === value.brand) ? (
                <option value={value.brand}>{value.brand}</option>
              ) : null}
            </select>
          </label>

          <label className="block text-sm">
            <span className="label-micro">Город бренда</span>
            <select
              name="city"
              defaultValue={value.city}
              className="mt-1 w-full border border-line bg-paper px-2 py-1.5 text-sm focus:border-ink focus:outline-none"
            >
              <option value="">Любой город</option>
              {cities.map((city) => (
                <option key={city.city} value={city.city}>
                  {city.city} · {city.count}
                </option>
              ))}
              {value.city && !cities.some((city) => city.city === value.city) ? (
                <option value={value.city}>{value.city}</option>
              ) : null}
            </select>
          </label>
        </fieldset>

        {attributes.map((attribute) => (
          <fieldset key={attribute.code} className="space-y-1.5 sm:col-span-2 lg:col-span-3">
            <legend className="label-micro">{attribute.name}</legend>
            <div className="flex flex-wrap gap-x-5 gap-y-1.5">
              {attribute.options.map((option) => (
                <label key={option.slug} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    name={`attr[${attribute.code}]`}
                    value={option.slug}
                    defaultChecked={(value.attributes[attribute.code] ?? []).includes(option.slug)}
                    className="accent-ink"
                  />
                  <span>{option.name}</span>
                  <span className="text-xs tabular-nums text-muted">{option.count}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}

        <div className="flex items-end gap-3 sm:col-span-2 lg:col-span-3">
          <button
            type="submit"
            className="bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink/90"
          >
            Применить
          </button>
          <button
            type="button"
            onClick={onReset}
            className="text-sm text-muted underline underline-offset-4 hover:text-ink"
          >
            Сбросить
          </button>
        </div>
      </form>
    </details>
  );
}


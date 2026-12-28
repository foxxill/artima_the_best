import type { AvailabilityMode, ListingSort } from '../../api/types';

/** Подписи режимов наличия (`CAT-03`): чекбоксы панели фильтров и чипы. */
export const AVAILABILITY_LABELS: Readonly<Record<AvailabilityMode, string>> = {
  IN_STOCK: 'В наличии',
  MADE_TO_ORDER: 'Под заказ',
  PREORDER: 'Предзаказ',
  ONE_OF_A_KIND: 'Единственный экземпляр',
  LIMITED_EDITION: 'Лимитированная серия',
};

export const AVAILABILITY_MODES: readonly AvailabilityMode[] = [
  'IN_STOCK',
  'MADE_TO_ORDER',
  'PREORDER',
  'ONE_OF_A_KIND',
  'LIMITED_EDITION',
];

/** Подписи сортировок (`CAT-04`): «Рекомендуем» — по умолчанию. */
export const SORT_LABELS: Readonly<Record<ListingSort, string>> = {
  recommended: 'Рекомендуем',
  new: 'Свежее',
  price_asc: 'Сначала дешевле',
  price_desc: 'Сначала дороже',
  fast_shipping: 'Быстрая отправка',
};

export const SORT_OPTIONS: readonly ListingSort[] = [
  'recommended',
  'new',
  'price_asc',
  'price_desc',
  'fast_shipping',
];

/** Порог «отправка в течение N дней»: подписи корзин фасета. */
export const LEAD_DAYS_OPTIONS: readonly { readonly maxDays: number; readonly label: string }[] = [
  { maxDays: 1, label: 'в течение 1 дня' },
  { maxDays: 3, label: 'в течение 3 дней' },
  { maxDays: 7, label: 'в течение 7 дней' },
  { maxDays: 14, label: 'в течение 14 дней' },
  { maxDays: 30, label: 'в течение 30 дней' },
];

export function leadDaysLabel(maxDays: number): string {
  return (
    LEAD_DAYS_OPTIONS.find((option) => option.maxDays === maxDays)?.label ??
    `в течение ${String(maxDays)} дн.`
  );
}

export function readSort(raw: string | null): ListingSort {
  return raw !== null && raw in SORT_LABELS ? (raw as ListingSort) : 'recommended';
}

export function parseAvailability(raw: string | null): AvailabilityMode[] {
  if (!raw) {
    return [];
  }
  return raw
    .split(',')
    .map((item) => item.trim().toUpperCase())
    .filter((item): item is AvailabilityMode => item in AVAILABILITY_LABELS);
}

export function parseTags(raw: string | null): string[] {
  if (!raw) {
    return [];
  }
  return raw
    .split(',')
    .map((tag) => tag.trim().toLowerCase())
    .filter((tag) => tag.length > 0);
}

/** `attr[<код>]` из адреса: код определения → выбранные значения. */
export function parseAttributes(params: URLSearchParams): Record<string, string[]> {
  const attributes: Record<string, string[]> = {};
  for (const key of params.keys()) {
    const match = /^attr\[(.+)\]$/.exec(key);
    if (!match) {
      continue;
    }
    const code = (match[1] ?? '').trim();
    if (code.length === 0) {
      continue;
    }
    const values = params.getAll(key).flatMap((value) => value.split(','));
    attributes[code] = [
      ...new Set([...(attributes[code] ?? []), ...values.map((value) => value.trim())].filter((value) => value.length > 0)),
    ];
  }
  return attributes;
}

/** Русская форма числительного: 1 товар, 2 товара, 5 товаров. */
export function productsCountLabel(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) {
    return `${String(count)} товар`;
  }
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return `${String(count)} товара`;
  }
  return `${String(count)} товаров`;
}

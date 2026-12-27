import type { AvailabilityMode, SellerProduct } from '../../api/types';

/** Подписи режимов для формы и карточки. */
export const AVAILABILITY_MODE_LABELS: Record<AvailabilityMode, string> = {
  IN_STOCK: 'В наличии',
  MADE_TO_ORDER: 'Изготовление на заказ',
  PREORDER: 'Предзаказ',
  ONE_OF_A_KIND: 'Единственный экземпляр',
  LIMITED_EDITION: 'Лимитированная серия',
};

/**
 * Бейдж режима для плитки листинга. У поиска и рекомендаций режима нет —
 * бейдж просто не показывается.
 */
export function listingAvailabilityBadge(item: {
  readonly availabilityMode?: AvailabilityMode;
  readonly productionDaysMin?: number | null;
  readonly productionDaysMax?: number | null;
}): string | null {
  switch (item.availabilityMode) {
    case 'MADE_TO_ORDER':
      return `под заказ${daysRange(item.productionDaysMin ?? null, item.productionDaysMax ?? null)}`;
    case 'PREORDER':
      return 'предзаказ';
    case 'ONE_OF_A_KIND':
      return '1 из 1';
    case 'LIMITED_EDITION':
      return 'тираж';
    default:
      return null;
  }
}

function daysRange(min: number | null, max: number | null): string {
  if (min === null || max === null) {
    return '';
  }
  return min === max ? ` ${min} дн.` : ` ${min}–${max} дн.`;
}

/** Значения секции «Наличие и сроки» в форме: всё строками, как в остальных полях. */
export interface AvailabilityFormValues {
  readonly availabilityMode: AvailabilityMode;
  readonly productionDaysMin: string;
  readonly productionDaysMax: string;
  /** `yyyy-mm-dd` для `input type="date"`. */
  readonly preorderShipDate: string;
  readonly editionSize: string;
  readonly editionNumber: string;
}

/** Поля режима для API: неактуальные поля уходят `null`, чтобы очистить старые значения. */
export interface AvailabilityPayload {
  readonly availabilityMode: AvailabilityMode;
  readonly productionDaysMin: number | null;
  readonly productionDaysMax: number | null;
  readonly preorderShipDate: string | null;
  readonly editionSize: number | null;
  readonly editionNumber: number | null;
}

export function emptyAvailabilityForm(): AvailabilityFormValues {
  return {
    availabilityMode: 'IN_STOCK',
    productionDaysMin: '',
    productionDaysMax: '',
    preorderShipDate: '',
    editionSize: '',
    editionNumber: '',
  };
}

export function toAvailabilityForm(product: SellerProduct): AvailabilityFormValues {
  return {
    availabilityMode: product.availabilityMode,
    productionDaysMin: product.productionDaysMin === null ? '' : String(product.productionDaysMin),
    productionDaysMax: product.productionDaysMax === null ? '' : String(product.productionDaysMax),
    preorderShipDate:
      product.preorderShipDate === null ? '' : product.preorderShipDate.slice(0, 10),
    editionSize: product.editionSize === null ? '' : String(product.editionSize),
    editionNumber: product.editionNumber === null ? '' : String(product.editionNumber),
  };
}

/**
 * Проверка полей режима в форме (`STU-10`): повторяет серверные инварианты,
 * чтобы бренд видел ошибку до запроса. Неактуальные поля уходят `null`.
 */
export function validateAvailabilityForm(
  values: AvailabilityFormValues,
  now: Date = new Date(),
): { readonly error: string | null; readonly payload: AvailabilityPayload | null } {
  const mode = values.availabilityMode;
  const min = parsePositiveInt(values.productionDaysMin);
  const max = parsePositiveInt(values.productionDaysMax);
  const size = parsePositiveInt(values.editionSize);
  const number = parsePositiveInt(values.editionNumber);
  const hasDays = values.productionDaysMin.trim() !== '' || values.productionDaysMax.trim() !== '';
  const hasDate = values.preorderShipDate.trim() !== '';
  const hasEdition = values.editionSize.trim() !== '' || values.editionNumber.trim() !== '';
  const empty: AvailabilityPayload = {
    availabilityMode: mode,
    productionDaysMin: null,
    productionDaysMax: null,
    preorderShipDate: null,
    editionSize: null,
    editionNumber: null,
  };

  switch (mode) {
    case 'IN_STOCK':
    case 'ONE_OF_A_KIND':
      if (hasDays || hasDate || hasEdition) {
        return { error: 'Для этого режима сроки и тираж не заполняются', payload: null };
      }
      return { error: null, payload: empty };
    case 'MADE_TO_ORDER': {
      if (min === null || max === null) {
        return { error: 'Изготовление на заказ: укажите минимум и максимум дней', payload: null };
      }
      if (max < min || max > 365) {
        return {
          error: 'Срок изготовления: от 1 до 365 дней, минимум не больше максимума',
          payload: null,
        };
      }
      if (hasDate || hasEdition) {
        return { error: 'Для изготовления на заказ дата и тираж не заполняются', payload: null };
      }
      return { error: null, payload: { ...empty, productionDaysMin: min, productionDaysMax: max } };
    }
    case 'PREORDER': {
      const date = parseDate(values.preorderShipDate);
      if (date === null) {
        return { error: 'Предзаказ: укажите дату отправки', payload: null };
      }
      if (date.getTime() <= startOfDay(now).getTime()) {
        return { error: 'Предзаказ: дата отправки должна быть в будущем', payload: null };
      }
      if (hasDays || hasEdition) {
        return { error: 'Для предзаказа срок и тираж не заполняются', payload: null };
      }
      return { error: null, payload: { ...empty, preorderShipDate: date.toISOString() } };
    }
    case 'LIMITED_EDITION': {
      if (size === null) {
        return { error: 'Лимитированная серия: укажите размер тиража', payload: null };
      }
      if (number !== null && number > size) {
        return { error: 'Номер экземпляра не больше размера тиража', payload: null };
      }
      if (hasDays || hasDate) {
        return { error: 'Для лимитированной серии сроки не заполняются', payload: null };
      }
      return { error: null, payload: { ...empty, editionSize: size, editionNumber: number } };
    }
    default:
      return { error: 'Неизвестный режим наличия', payload: null };
  }
}

/** Целое положительное из строки формы; пустая строка и мусор — `null`. */
function parsePositiveInt(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  return parsed > 0 ? parsed : null;
}

/** `yyyy-mm-dd` → полночь UTC: сервер сравнивает момент времени. */
function parseDate(value: string): Date | null {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return null;
  }
  const date = new Date(`${trimmed}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function startOfDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
}

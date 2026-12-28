import { DomainError } from '../../../shared/kernel/errors/domain-error.js';
import {
  shiftDateOverVacation,
  vacationPhase,
  type VacationWindow,
} from '../../../shared/kernel/schedule/vacation.js';
import type { ProductAvailabilityMode } from './product.entity.js';

/** Предел диапазона изготовления: тот же горизонт, что у отложенной публикации. */
export const MAX_PRODUCTION_DAYS = 365;

/** Поля режима наличия: их состав и допустимые сочетания проверяет `assertAvailability`. */
export interface AvailabilityFields {
  readonly availabilityMode: ProductAvailabilityMode;
  readonly productionDaysMin: number | null;
  readonly productionDaysMax: number | null;
  readonly preorderShipDate: Date | null;
  readonly editionSize: number | null;
  readonly editionNumber: number | null;
}

/** То, что политике нужно знать о вариантах: остаток и активность. */
export interface AvailabilityVariant {
  readonly stockQty: number | null;
  readonly reservedQty: number;
  readonly isActive: boolean;
}

/** Готовая к показу сводка: одна на PDP, листинг и кабинет бренда. */
export interface ProductAvailabilityView {
  readonly mode: ProductAvailabilityMode;
  readonly canBuyNow: boolean;
  /** Ожидаемая дата отправки: предзаказ или максимум срока изготовления. */
  readonly shipDate: Date | null;
  /** Остаток в штуках; `null` — безлимит (изготовление на заказ). */
  readonly stockLeft: number | null;
  /** Осталось экземпляров тиража; `null` — режим не пронумерован. */
  readonly editionLeft: number | null;
  readonly label: string;
  readonly badge: string | null;
}

/**
 * Инварианты режима (этап 2.1). База — CHECK в миграции, здесь то, что нельзя выразить
 * в БД: дата предзаказа в будущем и суммарный остаток единственного экземпляра.
 */
export function assertAvailability(
  fields: AvailabilityFields,
  now: Date = new Date(),
  variants?: readonly AvailabilityVariant[],
): void {
  assertDaysPair(fields);
  assertPreorderDate(fields, now);
  assertEdition(fields);
  assertModeFields(fields);
  if (fields.availabilityMode === 'ONE_OF_A_KIND' && variants) {
    assertSingleUnitStock(variants);
  }
}

function assertDaysPair(fields: AvailabilityFields): void {
  const { productionDaysMin: min, productionDaysMax: max } = fields;
  if ((min === null) !== (max === null)) {
    throw DomainError.validation(
      'AVAILABILITY_INCOMPLETE',
      'Срок изготовления: укажите и минимум, и максимум дней',
    );
  }
  if (min === null || max === null) {
    return;
  }
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min) {
    throw DomainError.validation(
      'AVAILABILITY_INVALID',
      'Срок изготовления: целые дни, минимум ≥ 1 и не больше максимума',
    );
  }
  if (max > MAX_PRODUCTION_DAYS) {
    throw DomainError.validation(
      'AVAILABILITY_INVALID',
      `Срок изготовления: не больше ${MAX_PRODUCTION_DAYS} дней`,
    );
  }
}

function assertPreorderDate(fields: AvailabilityFields, now: Date): void {
  if (fields.availabilityMode !== 'PREORDER') {
    return;
  }
  if (fields.preorderShipDate === null) {
    throw DomainError.validation(
      'AVAILABILITY_INCOMPLETE',
      'Предзаказ: укажите дату отправки',
    );
  }
  if (fields.preorderShipDate.getTime() <= now.getTime()) {
    throw DomainError.validation(
      'AVAILABILITY_INVALID',
      'Предзаказ: дата отправки должна быть в будущем',
    );
  }
}

function assertEdition(fields: AvailabilityFields): void {
  const { editionSize: size, editionNumber: number } = fields;
  if (number !== null) {
    if (size === null) {
      throw DomainError.validation(
        'EDITION_INVALID',
        'Номер экземпляра задаётся вместе с размером тиража',
      );
    }
    if (!Number.isInteger(number) || number < 1 || number > size) {
      throw DomainError.validation(
        'EDITION_INVALID',
        'Номер экземпляра: от 1 до размера тиража',
      );
    }
  }
  if (size !== null && (!Number.isInteger(size) || size < 1)) {
    throw DomainError.validation('EDITION_INVALID', 'Размер тиража: целое число ≥ 1');
  }
}

/** Поля, которые не относятся к выбранному режиму, отклоняем: иначе карточка противоречива. */
function assertModeFields(fields: AvailabilityFields): void {
  const hasDays = fields.productionDaysMin !== null;
  const hasPreorder = fields.preorderShipDate !== null;
  const hasEdition = fields.editionSize !== null || fields.editionNumber !== null;

  switch (fields.availabilityMode) {
    case 'IN_STOCK':
    case 'ONE_OF_A_KIND':
      if (hasDays || hasPreorder || hasEdition) {
        throw notApplicable(fields.availabilityMode);
      }
      return;
    case 'MADE_TO_ORDER':
      if (!hasDays) {
        throw DomainError.validation(
          'AVAILABILITY_INCOMPLETE',
          'Изготовление на заказ: укажите срок в днях',
        );
      }
      if (hasPreorder || hasEdition) {
        throw notApplicable(fields.availabilityMode);
      }
      return;
    case 'PREORDER':
      if (hasDays || hasEdition) {
        throw notApplicable(fields.availabilityMode);
      }
      return;
    case 'LIMITED_EDITION':
      if (fields.editionSize === null) {
        throw DomainError.validation(
          'AVAILABILITY_INCOMPLETE',
          'Лимитированная серия: укажите размер тиража',
        );
      }
      if (hasDays || hasPreorder) {
        throw notApplicable(fields.availabilityMode);
      }
      return;
    default:
      throw DomainError.validation('AVAILABILITY_INVALID', 'Неизвестный режим наличия');
  }
}

function notApplicable(mode: ProductAvailabilityMode): DomainError {
  return DomainError.validation(
    'AVAILABILITY_INVALID',
    'Для выбранного режима эти поля не заполняются',
    { mode },
  );
}

/** Единственный экземпляр: остаток каждого активного варианта — 0 или 1, безлимита нет. */
function assertSingleUnitStock(variants: readonly AvailabilityVariant[]): void {
  const active = variants.filter((variant) => variant.isActive);
  const total = active.reduce((sum, variant) => sum + (variant.stockQty ?? 0), 0);
  const unlimited = active.some((variant) => variant.stockQty === null);
  if (unlimited || total > 1) {
    throw DomainError.validation(
      'INVALID_QTY',
      'Единственный экземпляр: допустим остаток не больше 1 штуки',
    );
  }
}

/** `ONE_OF_A_KIND` продаётся только по одной штуке: проверка корзины и checkout. */
export function assertSingleUnitQty(mode: ProductAvailabilityMode, qty: number): void {
  if (mode === 'ONE_OF_A_KIND' && qty > 1) {
    throw DomainError.validation(
      'INVALID_QTY',
      'Единственный экземпляр: можно купить только 1 шт.',
      { maxQty: 1 },
    );
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Сводка наличия для витрины: остаток, дата отправки, подпись и бейдж.
 * Отпуск бренда (этап 3.6): расчётная дата отправки сдвигается на окно отпуска
 * (`PDP-06`), а активный отпуск `HIDE_BUY` убирает возможность покупки.
 */
export function describeAvailability(
  product: AvailabilityFields & { readonly variants: readonly AvailabilityVariant[] },
  now: Date = new Date(),
  vacation?: VacationWindow | null,
): ProductAvailabilityView {
  const mode = product.availabilityMode;
  const stockLeft = sumStockLeft(product.variants);
  const editionLeft = editionLeftOf(product);
  const baseShipDate =
    mode === 'PREORDER'
      ? product.preorderShipDate
      : mode === 'MADE_TO_ORDER' && product.productionDaysMax !== null
        ? new Date(now.getTime() + product.productionDaysMax * DAY_MS)
        : null;
  const shipDate = baseShipDate
    ? shiftDateOverVacation(baseShipDate, vacation, now)
    : null;
  const hasStock = stockLeft === null || stockLeft > 0;
  const buyable = mode === 'PREORDER' || mode === 'MADE_TO_ORDER' ? true : hasStock;
  const hidesBuy = vacationPhase(vacation, now) === 'ACTIVE' && vacation?.mode === 'HIDE_BUY';

  return {
    mode,
    canBuyNow: buyable && !hidesBuy,
    shipDate,
    stockLeft,
    editionLeft,
    label: describeLabel(product, stockLeft, editionLeft, shipDate),
    badge: describeBadge(product),
  };
}

/**
 * Диапазон даты отправки для расчётной доставки (`PDP-06`): наличие — «сейчас»,
 * изготовление на заказ — срок в днях, предзаказ — дата отправки. Отпуск бренда
 * сдвигает диапазон уже в порту логистики.
 */
export function shipDateRange(
  product: AvailabilityFields,
  now: Date = new Date(),
): { readonly from: Date; readonly to: Date } {
  if (product.availabilityMode === 'PREORDER' && product.preorderShipDate !== null) {
    return { from: product.preorderShipDate, to: product.preorderShipDate };
  }
  if (
    product.availabilityMode === 'MADE_TO_ORDER' &&
    product.productionDaysMin !== null &&
    product.productionDaysMax !== null
  ) {
    return {
      from: new Date(now.getTime() + product.productionDaysMin * DAY_MS),
      to: new Date(now.getTime() + product.productionDaysMax * DAY_MS),
    };
  }
  return { from: now, to: now };
}

/** Остаток по активным вариантам; `null` — хотя бы один безлимитный. */
function sumStockLeft(variants: readonly AvailabilityVariant[]): number | null {
  const active = variants.filter((variant) => variant.isActive);
  if (active.length === 0) {
    return 0;
  }
  if (active.some((variant) => variant.stockQty === null)) {
    return null;
  }
  return active.reduce(
    (sum, variant) => sum + Math.max((variant.stockQty ?? 0) - variant.reservedQty, 0),
    0,
  );
}

/** Сколько экземпляров тиража ещё не пронумеровано; `null` — режим не про тираж. */
function editionLeftOf(product: AvailabilityFields): number | null {
  if (product.availabilityMode !== 'LIMITED_EDITION' || product.editionSize === null) {
    return null;
  }
  return Math.max(product.editionSize - (product.editionNumber ?? 0), 0);
}

function describeLabel(
  product: AvailabilityFields,
  stockLeft: number | null,
  editionLeft: number | null,
  shipDate: Date | null,
): string {
  switch (product.availabilityMode) {
    case 'IN_STOCK':
      if (stockLeft === null) {
        return 'В наличии';
      }
      return stockLeft > 0 ? `В наличии · осталось ${stockLeft}` : 'Нет в наличии';
    case 'MADE_TO_ORDER':
      return `Под заказ · ${formatDaysRange(product.productionDaysMin, product.productionDaysMax)}`;
    case 'PREORDER':
      return shipDate === null ? 'Предзаказ' : `Предзаказ · отправка ${formatDate(shipDate)}`;
    case 'ONE_OF_A_KIND':
      return stockLeft !== null && stockLeft > 0 ? 'Единственный экземпляр' : 'Продано';
    case 'LIMITED_EDITION': {
      if (editionLeft === null || editionLeft <= 0) {
        return 'Тираж распродан';
      }
      const size = product.editionSize ?? 0;
      return product.editionNumber === null
        ? `Тираж: ${size} шт.`
        : `Тираж: ${product.editionNumber} из ${size}`;
    }
    default:
      return 'Наличие уточняется';
  }
}

function describeBadge(product: AvailabilityFields): string | null {
  switch (product.availabilityMode) {
    case 'MADE_TO_ORDER':
      return 'под заказ';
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

function formatDaysRange(min: number | null, max: number | null): string {
  if (min === null || max === null) {
    return 'срок уточняется';
  }
  return min === max ? `${min} дн.` : `${min}–${max} дн.`;
}

/** Дата отправки в подписи — без локали: результат не зависит от окружения. */
function formatDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}`;
}


import type {
  ShippingMethodRecord,
  ShippingProfileRecord,
  ShippingQuote,
  ShippingQuoteInput,
  TaxCalculation,
  TaxRuleRecord,
} from './shipping.entity.js';

/** Причина недоступности метода: регион покупателя вне зоны доставки. */
export const DELIVERY_NOT_AVAILABLE = 'DELIVERY_NOT_AVAILABLE';

/**
 * Расчёт одного метода доставки (этап 6.2, `CRT-08`): зона, тариф и порог
 * бесплатной доставки. Самовывоз всегда бесплатный, регион ему не важен.
 */
export function quoteShippingMethod(
  method: ShippingMethodRecord,
  profile: Pick<ShippingProfileRecord, 'freeFromMinor'>,
  input: ShippingQuoteInput,
): ShippingQuote {
  const isPickup = method.kind === 'PICKUP';
  const base = {
    methodId: method.id,
    code: method.code,
    name: method.name,
    kind: method.kind,
    minDays: method.minDays,
    maxDays: method.maxDays,
    isPickup,
  };

  if (!method.isActive) {
    return { ...base, priceMinor: 0, available: false, reason: DELIVERY_NOT_AVAILABLE };
  }
  if (!isPickup && !zoneCovers(method.zones, input.region)) {
    return { ...base, priceMinor: 0, available: false, reason: DELIVERY_NOT_AVAILABLE };
  }

  return {
    ...base,
    priceMinor: isPickup ? 0 : shippingPriceMinor(method, profile, input),
    available: true,
    reason: null,
  };
}

/** Все методы профиля по порядку: недоступные остаются в списке с причиной. */
export function quoteShippingProfile(
  profile: ShippingProfileRecord,
  input: ShippingQuoteInput,
): ShippingQuote[] {
  return [...profile.methods]
    .sort((left, right) => left.position - right.position)
    .map((method) => quoteShippingMethod(method, profile, input));
}

/** Первый доступный метод — значение по умолчанию для бренда. */
export function pickDefaultQuote(quotes: readonly ShippingQuote[]): ShippingQuote | null {
  return quotes.find((quote) => quote.available) ?? null;
}

/**
 * Налог по правилу (`D-01`): при включённой в цену ставке налог выделяется
 * из суммы, при начислении сверху — добавляется к ней.
 */
export function calculateTax(totalMinor: number, rule: TaxRuleRecord): TaxCalculation {
  const taxMinor = rule.isIncluded
    ? Math.round((totalMinor * rule.rateBps) / (10_000 + rule.rateBps))
    : Math.round((totalMinor * rule.rateBps) / 10_000);
  return {
    code: rule.code,
    name: rule.name,
    rateBps: rule.rateBps,
    isIncluded: rule.isIncluded,
    taxMinor,
  };
}

/** Срок доставки метода: обработка бренда плюс транзит перевозчика. */
export function deliveryDays(
  profile: Pick<ShippingProfileRecord, 'handlingDays'>,
  method: Pick<ShippingMethodRecord, 'minDays' | 'maxDays'>,
): { minDays: number; maxDays: number } {
  return {
    minDays: profile.handlingDays + method.minDays,
    maxDays: profile.handlingDays + method.maxDays,
  };
}

function zoneCovers(zones: readonly string[], region: string | null): boolean {
  if (zones.length === 0) {
    return true;
  }
  if (region === null) {
    return false;
  }
  const normalized = region.trim().toLowerCase();
  return zones.some((zone) => zone.trim().toLowerCase() === normalized);
}

function shippingPriceMinor(
  method: ShippingMethodRecord,
  profile: Pick<ShippingProfileRecord, 'freeFromMinor'>,
  input: ShippingQuoteInput,
): number {
  const threshold = method.freeFromMinor ?? profile.freeFromMinor;
  if (threshold !== null && input.itemsTotalMinor >= threshold) {
    return 0;
  }
  switch (method.tariffKind) {
    case 'FREE_FROM':
      return 0;
    case 'PER_ITEM':
      return method.tariffMinor * Math.max(1, input.itemCount);
    case 'WEIGHT':
      return method.tariffMinor * Math.max(1, Math.ceil(input.weightKg));
    case 'FIX':
    default:
      return method.tariffMinor;
  }
}

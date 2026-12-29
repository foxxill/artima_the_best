/** Типы тарифов доставки (этап 6.2, `CRT-08`). */
export const SHIPPING_TARIFF_KINDS = ['FIX', 'PER_ITEM', 'WEIGHT', 'FREE_FROM'] as const;
export type ShippingTariffKind = (typeof SHIPPING_TARIFF_KINDS)[number];

/** Вид получения: курьер, почта/перевозчик, самовывоз. */
export const SHIPPING_METHOD_KINDS = ['COURIER', 'POST', 'PICKUP'] as const;
export type ShippingMethodKind = (typeof SHIPPING_METHOD_KINDS)[number];

export interface ShippingMethodRecord {
  readonly id: string;
  readonly profileId: string;
  readonly code: string;
  readonly name: string;
  readonly kind: ShippingMethodKind;
  readonly tariffKind: ShippingTariffKind;
  readonly tariffMinor: number;
  readonly freeFromMinor: number | null;
  readonly minDays: number;
  readonly maxDays: number;
  /** Коды регионов РФ; пустой список — вся Россия (упрощённый справочник `ST-16`). */
  readonly zones: readonly string[];
  readonly isActive: boolean;
  readonly position: number;
}

export interface ShippingProfileRecord {
  readonly id: string;
  readonly shopId: string;
  readonly handlingDays: number;
  readonly freeFromMinor: number | null;
  /** Минимальная сумма заказа бренда (`P2`-поле), `NULL` — нет порога. */
  readonly minOrderMinor: number | null;
  readonly isActive: boolean;
  readonly methods: readonly ShippingMethodRecord[];
}

export interface TaxRuleRecord {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly rateBps: number;
  readonly isIncluded: boolean;
  readonly isActive: boolean;
}

/** Метод в запросе продавца: `PUT /api/studio/shipping`. */
export interface ShippingMethodInput {
  readonly code: string;
  readonly name: string;
  readonly kind: ShippingMethodKind;
  readonly tariffKind: ShippingTariffKind;
  readonly tariffMinor: number;
  readonly freeFromMinor: number | null;
  readonly minDays: number;
  readonly maxDays: number;
  readonly zones: readonly string[];
  readonly isActive: boolean;
}

export interface ShippingProfileInput {
  readonly handlingDays: number;
  readonly freeFromMinor: number | null;
  readonly minOrderMinor: number | null;
  readonly isActive: boolean;
  readonly methods: readonly ShippingMethodInput[];
}

/** Вход расчёта доставки: сумма позиций, число позиций, вес и регион покупателя. */
export interface ShippingQuoteInput {
  readonly itemsTotalMinor: number;
  readonly itemCount: number;
  readonly weightKg: number;
  readonly region: string | null;
}

/** Расчёт одного метода: цена, сроки и доступность для адреса покупателя. */
export interface ShippingQuote {
  readonly methodId: string;
  readonly code: string;
  readonly name: string;
  readonly kind: ShippingMethodKind;
  readonly priceMinor: number;
  readonly minDays: number;
  readonly maxDays: number;
  readonly isPickup: boolean;
  readonly available: boolean;
  readonly reason: string | null;
}

/** Налог по правилу (`D-01`): ставка, включён ли в цену и сумма налога. */
export interface TaxCalculation {
  readonly code: string;
  readonly name: string;
  readonly rateBps: number;
  readonly isIncluded: boolean;
  readonly taxMinor: number;
}

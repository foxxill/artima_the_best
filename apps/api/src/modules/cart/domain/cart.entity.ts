/** Максимум на один вариант: то же значение, что CHECK `CartItem_qty_range_chk` (MVP §9.2). */
export const MAX_CART_ITEM_QTY = 10;

/** Строка `cart.CartItem`; снимки — для рендера, checkout перечитывает каталог. */
export interface CartItemRecord {
  readonly id: string;
  readonly cartId: string;
  readonly productId: string;
  readonly variantId: string;
  readonly shopId: string;
  readonly qty: number;
  readonly titleSnapshot: string;
  readonly variantTitleSnapshot: string;
  readonly priceMinorSnapshot: number;
  readonly coverUrlSnapshot: string | null;
  readonly isAvailable: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CartRecord {
  readonly id: string;
  readonly userId: string;
  readonly currency: string;
  readonly items: readonly CartItemRecord[];
}

/** Данные для вставки/обновления позиции после проверки каталога. */
export interface AddCartItemData {
  readonly productId: string;
  readonly variantId: string;
  readonly shopId: string;
  readonly qty: number;
  readonly titleSnapshot: string;
  readonly variantTitleSnapshot: string;
  readonly priceMinorSnapshot: number;
  readonly coverUrlSnapshot: string | null;
}

export interface CartAvailabilityPatch {
  readonly itemId: string;
  readonly isAvailable: boolean;
}

/**
 * Позиция в ответе API. Slug мастерской и товара читаются из публичных API
 * `catalog`/`shops`: в `CartItem` их снимков нет (baseline §16.8).
 */
export interface CartItemView {
  readonly id: string;
  readonly productId: string;
  readonly variantId: string;
  readonly shopId: string;
  readonly productSlug: string | null;
  readonly shopSlug: string | null;
  readonly shopName: string | null;
  /** Данные для выбора доставки на checkout: тариф и доступность самовывоза. */
  readonly shopShippingPriceMinor: number | null;
  readonly shopPickupAvailable: boolean | null;
  /** Срок изготовления: `variant.leadTimeDays ?? product.leadTimeDays` (этап 5). */
  readonly leadTimeDays: number | null;
  /** Условия возврата бренда: показываются до оплаты (этап 5). */
  readonly shopReturnPolicy: string | null;
  readonly title: string;
  readonly variantTitle: string;
  readonly priceMinorSnapshot: number;
  readonly qty: number;
  readonly coverUrl: string | null;
  readonly availableQty: number | null;
  readonly isAvailable: boolean;
}

export interface CartView {
  readonly currency: string;
  readonly items: readonly CartItemView[];
  readonly itemsTotalMinor: number;
  readonly hasUnavailable: boolean;
}

/** Внутренний снимок для checkout: снимки цен + id для очистки после оплаты. */
export interface CheckoutCartItem {
  readonly id: string;
  readonly productId: string;
  readonly variantId: string;
  readonly shopId: string;
  readonly qty: number;
  readonly titleSnapshot: string;
  readonly variantTitleSnapshot: string;
  readonly priceMinorSnapshot: number;
  readonly coverUrlSnapshot: string | null;
}

export interface CheckoutCart {
  /** `null` — корзины ещё нет; items тогда пуст. */
  readonly cartId: string | null;
  readonly currency: string;
  readonly items: readonly CheckoutCartItem[];
}
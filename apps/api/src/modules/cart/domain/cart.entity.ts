/** Максимум на один вариант: то же значение, что CHECK `CartItem_qty_range_chk` (MVP §9.2). */
export const MAX_CART_ITEM_QTY = 10;

/**
 * Владелец корзины (этап 6.1): вошедший пользователь или гость по токену из cookie.
 * У гостя в БД лежит только хеш токена и срок жизни корзины.
 */
export type CartOwner =
  | { readonly kind: 'user'; readonly userId: string }
  | { readonly kind: 'guest'; readonly tokenHash: string; readonly expiresAt: Date };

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
  /** Текущая цена: обновляется при валидации корзины. */
  readonly priceMinorSnapshot: number;
  /** Цена в момент добавления (`E-04`): сравнение со снимком показывает изменение. */
  readonly priceMinorAdded: number;
  readonly coverUrlSnapshot: string | null;
  readonly isAvailable: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CartRecord {
  readonly id: string;
  readonly owner: CartOwner;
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
  readonly priceMinorAdded: number;
  readonly coverUrlSnapshot: string | null;
}

export interface CartAvailabilityPatch {
  readonly itemId: string;
  readonly isAvailable: boolean;
}

export interface CartPricePatch {
  readonly itemId: string;
  readonly priceMinorSnapshot: number;
}

/** Позиция слияния гостевой корзины в пользовательскую (`CRT-05`). */
export interface MergeCartItem {
  readonly item: AddCartItemData;
  /** Предел количества: `min(10, остаток, 1 для единственного экземпляра)`. */
  readonly maxQty: number;
}

/** Что изменилось с момента добавления позиции (`CRT-03`, `E-04`). */
export type CartItemChange =
  | 'PRICE_CHANGED'
  | 'PRODUCT_GONE'
  | 'UNAVAILABLE'
  | 'SHOP_ON_VACATION'
  | 'SHOP_CLOSING'
  | 'SHOP_SUSPENDED';

/** Почему бренд не принимает заказы; `null` — принимает. */
export type CartGroupUnavailableReason = 'SHOP_ON_VACATION' | 'SHOP_CLOSING' | 'SHOP_SUSPENDED';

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
  /** Текущая цена позиции (снимок после валидации). */
  readonly priceMinorSnapshot: number;
  /** Цена в момент добавления (`E-04`). */
  readonly priceMinorAdded: number;
  /** Цена из каталога сейчас; `null` — товар больше не продаётся. */
  readonly priceMinorCurrent: number | null;
  readonly priceChanged: boolean;
  readonly qty: number;
  readonly coverUrl: string | null;
  readonly availableQty: number | null;
  readonly isAvailable: boolean;
  /** Самое важное изменение позиции; `null` — всё как при добавлении. */
  readonly change: CartItemChange | null;
}

/** Группа корзины = бренд (`CRT-01`): позиции, подитог, доставка, срок. */
export interface CartGroupView {
  readonly shopId: string;
  readonly shopSlug: string | null;
  readonly shopName: string | null;
  readonly items: readonly CartItemView[];
  readonly itemsTotalMinor: number;
  readonly shippingPriceMinor: number | null;
  readonly pickupAvailable: boolean | null;
  /** Максимальный срок изготовления в группе; `null` — сроки не заданы. */
  readonly leadTimeDays: number | null;
  readonly isAvailable: boolean;
  readonly unavailableReason: CartGroupUnavailableReason | null;
}

/** Изменение, которое нужно показать покупателю (`CRT-03`). */
export interface CartChangeView {
  readonly itemId: string;
  readonly variantId: string;
  readonly title: string;
  readonly kind: CartItemChange;
  readonly priceMinorAdded: number | null;
  readonly priceMinorCurrent: number | null;
}

export interface CartView {
  readonly currency: string;
  readonly items: readonly CartItemView[];
  readonly groups: readonly CartGroupView[];
  readonly itemsTotalMinor: number;
  readonly hasUnavailable: boolean;
  /** Сколько заказов будет создано: по одному на бренд (`CRT-07`). */
  readonly ordersCount: number;
  /** Предупреждение о разделении заказа (`CRT-07`); `null` при одном бренде. */
  readonly ordersWarning: string | null;
  /** Список изменений: цена, наличие, отпуск, приостановка (`CRT-03`). */
  readonly changes: readonly CartChangeView[];
  /** Есть изменение цены — нужно явное подтверждение (`E-04`). */
  readonly requiresPriceConfirmation: boolean;
}

/** Пустая корзина: один и тот же ответ для гостя без cookie и вошедшего без строк. */
export function emptyCartView(): CartView {
  return {
    currency: 'RUB',
    items: [],
    groups: [],
    itemsTotalMinor: 0,
    hasUnavailable: false,
    ordersCount: 0,
    ordersWarning: null,
    changes: [],
    requiresPriceConfirmation: false,
  };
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
  readonly priceMinorAdded: number;
  readonly coverUrlSnapshot: string | null;
}

export interface CheckoutCart {
  /** `null` — корзины ещё нет; items тогда пуст. */
  readonly cartId: string | null;
  readonly currency: string;
  readonly items: readonly CheckoutCartItem[];
}
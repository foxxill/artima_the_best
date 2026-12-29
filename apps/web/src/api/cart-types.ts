/** Что изменилось с момента добавления позиции (`CRT-03`, `E-04`). */
export type CartItemChange =
  | 'PRICE_CHANGED'
  | 'PRODUCT_GONE'
  | 'UNAVAILABLE'
  | 'SHOP_ON_VACATION'
  | 'SHOP_CLOSING'
  | 'SHOP_SUSPENDED';

export type CartGroupUnavailableReason = 'SHOP_ON_VACATION' | 'SHOP_CLOSING' | 'SHOP_SUSPENDED';

export interface CartItemView {
  readonly id: string;
  readonly productId: string;
  readonly variantId: string;
  readonly shopId: string;
  readonly productSlug: string | null;
  readonly shopSlug: string | null;
  readonly shopName: string | null;
  readonly shopShippingPriceMinor: number | null;
  readonly shopPickupAvailable: boolean | null;
  /** Срок изготовления и условия возврата бренда: показываются до оплаты (этап 5). */
  readonly leadTimeDays: number | null;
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
  readonly ordersWarning: string | null;
  readonly changes: readonly CartChangeView[];
  /** Есть изменение цены — нужно явное подтверждение (`E-04`). */
  readonly requiresPriceConfirmation: boolean;
}
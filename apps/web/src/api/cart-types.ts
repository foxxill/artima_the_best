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
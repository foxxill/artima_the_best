export type ShopStatus = 'DRAFT' | 'ACTIVE' | 'SUSPENDED' | 'CLOSED';

/** Мастерская: одна на пользователя, доставка — фиксированный тариф и самовывоз (MVP §6.2). */
export interface Shop {
  readonly id: string;
  readonly ownerUserId: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string | null;
  readonly city: string | null;
  readonly logoUrl: string | null;
  readonly contactPhone: string | null;
  readonly pickupAddress: string | null;
  readonly status: ShopStatus;
  readonly isHidden: boolean;
  readonly shippingPriceMinor: number;
  readonly pickupAvailable: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CreateShopData {
  readonly ownerUserId: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string | null;
  readonly city: string | null;
  readonly logoUrl: string | null;
  readonly contactPhone: string | null;
  readonly pickupAddress: string | null;
  readonly shippingPriceMinor: number;
  readonly pickupAvailable: boolean;
}

/** `undefined` — не менять; `null` — очистить. */
export interface UpdateShopPatch {
  readonly name?: string;
  readonly description?: string | null;
  readonly city?: string | null;
  readonly logoUrl?: string | null;
  readonly contactPhone?: string | null;
  readonly pickupAddress?: string | null;
  readonly shippingPriceMinor?: number;
  readonly pickupAvailable?: boolean;
}

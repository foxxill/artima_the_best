export type CheckoutStep = 'CONTACT' | 'SHIPPING' | 'PAYMENT' | 'REVIEW';
export type CheckoutSessionStatus = 'OPEN' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED';

export interface CheckoutDeliveryOption {
  readonly methodId: string;
  readonly code: string;
  readonly name: string;
  readonly kind: 'COURIER' | 'POST' | 'PICKUP';
  readonly priceMinor: number;
  readonly minDays: number;
  readonly maxDays: number;
  readonly isPickup: boolean;
  readonly available: boolean;
  readonly reason: string | null;
}

export interface CheckoutGroupItem {
  readonly itemId: string;
  readonly productId: string;
  readonly variantId: string;
  readonly title: string;
  readonly variantTitle: string;
  readonly qty: number;
  readonly unitPriceMinor: number;
  readonly lineTotalMinor: number;
  readonly coverUrl: string | null;
  readonly leadTimeDays: number | null;
  readonly isAvailable: boolean;
}

export interface CheckoutReservation {
  readonly status: 'NONE' | 'ACTIVE' | 'EXPIRED';
  readonly expiresAt: string | null;
  readonly conflicts: readonly { readonly variantId: string; readonly reason: string }[];
}

export interface CheckoutGroup {
  readonly shopId: string;
  readonly shopName: string;
  readonly seller: {
    readonly name: string;
    readonly phone: string | null;
    readonly city: string | null;
    readonly address: string | null;
  };
  readonly items: readonly CheckoutGroupItem[];
  readonly itemsTotalMinor: number;
  readonly deliveryOptions: readonly CheckoutDeliveryOption[];
  readonly selectedMethodId: string | null;
  readonly deliveryAvailable: boolean;
  readonly deliveryError: string | null;
  readonly shippingCostMinor: number;
  readonly minOrderMinor: number | null;
  readonly minOrderShortfallMinor: number;
  readonly leadTimeDays: number | null;
  readonly reservation: CheckoutReservation;
  readonly totalMinor: number;
}

export interface CheckoutSession {
  readonly id: string;
  readonly status: CheckoutSessionStatus;
  readonly step: CheckoutStep;
  readonly expiresAt: string;
  readonly contact: {
    readonly name: string | null;
    readonly phone: string | null;
    readonly notes: string | null;
  };
  readonly address: {
    readonly line: string;
    readonly city: string | null;
    readonly region: string | null;
  } | null;
  readonly paymentMethod: string | null;
  readonly consents: { readonly offer: boolean; readonly privacy: boolean };
  readonly groups: readonly CheckoutGroup[];
  readonly totals: {
    readonly itemsMinor: number;
    readonly shippingMinor: number;
    readonly taxMinor: number;
    readonly totalMinor: number;
  };
  readonly tax: {
    readonly code: string;
    readonly name: string;
    readonly rateBps: number;
    readonly isIncluded: boolean;
    readonly taxMinor: number;
    readonly note: string;
  };
  readonly blockers: readonly string[];
  readonly canSubmit: boolean;
}

export interface CheckoutContactInput {
  readonly contactName: string;
  readonly contactPhone: string;
  readonly notes?: string;
}

export interface CheckoutShippingInput {
  readonly address?: {
    readonly line: string;
    readonly city?: string;
    readonly region?: string;
  };
  readonly delivery: readonly {
    readonly shopId: string;
    readonly methodId: string;
    readonly address?: string;
  }[];
}

export interface CheckoutPaymentInput {
  readonly paymentMethod: 'fake' | 'sbp' | 'card';
  readonly consents: { readonly offer: boolean; readonly privacy: boolean };
}

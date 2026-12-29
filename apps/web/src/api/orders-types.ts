export type OrderStatus =
  | 'PENDING_PAYMENT'
  | 'PAID'
  | 'SHIPPED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'REFUNDED';

export type DeliveryMethod = 'pickup' | 'shipping';
export type PaymentStatus = 'SUCCEEDED' | 'REQUIRES_ACTION' | 'FAILED';

export interface BuyerContacts {
  readonly name: string;
  readonly phone: string;
}

export interface SellerContacts {
  readonly name: string;
  readonly phone: string | null;
  readonly city: string | null;
  readonly address: string | null;
}

export interface OrderItem {
  readonly id: string;
  readonly productId: string;
  readonly variantId: string;
  readonly titleSnapshot: string;
  readonly variantTitleSnapshot: string;
  readonly variantAttributes: Readonly<Record<string, string>>;
  readonly coverUrlSnapshot: string | null;
  readonly unitPriceMinor: number;
  readonly qty: number;
  readonly lineTotalMinor: number;
  readonly leadTimeDays: number;
}

export interface OrderHistoryEntry {
  readonly id: string;
  readonly fromStatus: OrderStatus | null;
  readonly toStatus: OrderStatus;
  readonly actorType: 'BUYER' | 'SELLER' | 'ADMIN' | 'SYSTEM';
  readonly reason: string | null;
  readonly createdAt: string;
}

export interface Order {
  readonly id: string;
  readonly number: string;
  readonly checkoutId: string;
  /** Гость (этап 6.5): `null` до привязки заказа к аккаунту. */
  readonly buyerUserId: string | null;
  /** Снимок email покупателя на момент оформления. */
  readonly buyerEmailSnapshot: string | null;
  readonly shopId: string;
  readonly status: OrderStatus;
  readonly currency: string;
  readonly itemsTotalMinor: number;
  readonly shippingCostMinor: number;
  readonly totalMinor: number;
  readonly commissionRateBps: number;
  readonly platformFeeMinor: number;
  readonly sellerPayoutMinor: number;
  readonly shippingMethodName: string;
  readonly isPickupSnapshot: boolean;
  readonly shippingAddress: { readonly line?: string } | null;
  readonly shippingNotes: string | null;
  readonly buyerContacts: BuyerContacts | null;
  readonly sellerContacts: SellerContacts | null;
  readonly carrierName: string | null;
  readonly trackingNumber: string | null;
  readonly paidAt: string | null;
  readonly shippedAt: string | null;
  readonly completedAt: string | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly createdAt: string;
  readonly items: readonly OrderItem[];
  readonly history: readonly OrderHistoryEntry[];
}

export interface CheckoutOrder {
  readonly id: string;
  readonly number: string;
  readonly shopId: string;
  readonly shopName: string;
  readonly status: 'PENDING_PAYMENT' | 'PAID';
  readonly isPickup: boolean;
  readonly itemsTotalMinor: number;
  readonly shippingCostMinor: number;
  readonly totalMinor: number;
  readonly platformFeeMinor: number;
  readonly sellerPayoutMinor: number;
  readonly paymentStatus: PaymentStatus;
  readonly confirmationUrl: string | null;
}

export interface CheckoutResponse {
  readonly checkoutId: string;
  readonly status: 'COMPLETED';
  readonly totalMinor: number;
  readonly orders: readonly CheckoutOrder[];
}

export interface CheckoutDelivery {
  readonly shopId: string;
  readonly method: DeliveryMethod;
  readonly address?: string;
}

export interface CheckoutInput {
  /** Сессия оформления (этап 6.2): контакт, доставка и согласия берутся из неё. */
  readonly sessionId?: string;
  /** Гостевой checkout (этап 6.5, `CRT-06`): email для ссылки отслеживания. */
  readonly buyerEmail?: string;
  readonly contactName?: string;
  readonly contactPhone?: string;
  readonly delivery?: readonly CheckoutDelivery[];
  readonly notes?: string;
}

export interface PayResponse {
  readonly orderId: string;
  readonly status: 'PAID' | 'CANCELLED';
  readonly paymentStatus: 'SUCCEEDED' | 'FAILED';
}

/** Позиция в гостевом трекинге (`PUB-28`, этап 6.5). */
export interface TrackedOrderItem {
  readonly title: string;
  readonly variantTitle: string;
  readonly qty: number;
  readonly unitPriceMinor: number;
  readonly lineTotalMinor: number;
  readonly coverUrl: string | null;
}

export interface TrackedOrderTimelineEntry {
  readonly status: OrderStatus;
  readonly at: string;
  readonly reason: string | null;
}

export interface TrackedOrder {
  readonly id: string;
  readonly number: string;
  readonly status: OrderStatus;
  readonly shopId: string;
  readonly shopName: string | null;
  readonly currency: string;
  readonly itemsTotalMinor: number;
  readonly shippingCostMinor: number;
  readonly totalMinor: number;
  readonly createdAt: string;
  readonly paidAt: string | null;
  readonly shippedAt: string | null;
  readonly completedAt: string | null;
  readonly cancelledAt: string | null;
  readonly cancelReason: string | null;
  readonly isPickup: boolean;
  readonly shippingMethodName: string;
  readonly carrierName: string | null;
  readonly trackingNumber: string | null;
  readonly items: readonly TrackedOrderItem[];
  readonly timeline: readonly TrackedOrderTimelineEntry[];
  readonly actions: {
    readonly canCancel: boolean;
    readonly canReportProblem: boolean;
  };
}

export interface TrackedOrders {
  readonly email: string;
  readonly expiresAt: string;
  readonly orders: readonly TrackedOrder[];
}

export interface TrackLinkResponse {
  readonly sent: true;
  readonly expiresAt: string;
}

export type GuestOrderAction = 'cancel' | 'problem';

export interface GuestActionResponse {
  readonly ok: true;
  readonly status: OrderStatus;
}

export interface ClaimOrdersResponse {
  readonly claimed: number;
}
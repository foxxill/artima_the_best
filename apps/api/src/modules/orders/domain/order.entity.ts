export const ORDER_STATUSES = [
  'PENDING_PAYMENT',
  'PAID',
  'SHIPPED',
  'COMPLETED',
  'CANCELLED',
  'REFUNDED',
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type CheckoutStatus = 'PENDING' | 'COMPLETED' | 'FAILED';
export type ActorType = 'BUYER' | 'SELLER' | 'ADMIN' | 'SYSTEM';
export type DeliveryMethod = 'pickup' | 'shipping';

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

export interface OrderItemRecord {
  readonly id: string;
  readonly orderId: string;
  readonly productId: string;
  readonly variantId: string;
  readonly titleSnapshot: string;
  readonly variantTitleSnapshot: string;
  readonly variantAttributes: Readonly<Record<string, string>>;
  readonly skuSnapshot: string | null;
  readonly coverUrlSnapshot: string | null;
  readonly unitPriceMinor: number;
  readonly qty: number;
  readonly lineTotalMinor: number;
  readonly leadTimeDays: number;
}

export interface OrderStatusHistoryRecord {
  readonly id: string;
  readonly orderId: string;
  readonly fromStatus: OrderStatus | null;
  readonly toStatus: OrderStatus;
  readonly actorType: ActorType;
  readonly actorId: string | null;
  readonly reason: string | null;
  readonly meta: unknown;
  readonly createdAt: Date;
}

export interface OrderRecord {
  readonly id: string;
  readonly number: string;
  readonly checkoutId: string;
  /** Гость (этап 6.5): `null` до привязки заказа к аккаунту. */
  readonly buyerUserId: string | null;
  /** Снимок email покупателя на момент checkout (`ORD-05`, `CRT-20`). */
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
  readonly shippingMethodId: string | null;
  readonly shippingMethodName: string;
  readonly isPickupSnapshot: boolean;
  readonly shippingAddress: unknown;
  readonly shippingNotes: string | null;
  readonly buyerContacts: unknown;
  readonly sellerContacts: unknown;
  readonly carrierName: string | null;
  readonly trackingNumber: string | null;
  readonly paidAt: Date | null;
  readonly shippedAt: Date | null;
  readonly completedAt: Date | null;
  readonly cancelledAt: Date | null;
  readonly refundedAt: Date | null;
  readonly cancelReason: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface OrderDetails extends OrderRecord {
  readonly items: readonly OrderItemRecord[];
  readonly history: readonly OrderStatusHistoryRecord[];
}

/**
 * Заказ в админском списке (этап 6 «Демо v2»): без позиций и истории,
 * только снимок контактов покупателя и ключевые даты жизненного цикла.
 */
export interface AdminOrderSummary {
  readonly id: string;
  readonly number: string;
  readonly status: OrderStatus;
  readonly totalMinor: number;
  readonly shopId: string;
  readonly buyerUserId: string | null;
  readonly buyerContacts: BuyerContacts | null;
  readonly createdAt: Date;
  readonly paidAt: Date | null;
  readonly shippedAt: Date | null;
  readonly completedAt: Date | null;
}

/** Keyset-позиция списка заказов: порядок `createdAt DESC, id DESC`. */
export interface AdminOrderCursor {
  readonly createdAt: Date;
  readonly id: string;
}

export interface AdminOrderListQuery {
  /** Подстрока номера заказа, регистронезависимо. */
  readonly q?: string;
  readonly status?: OrderStatus;
  readonly shopId?: string;
  readonly buyerUserId?: string;
  readonly cursor?: AdminOrderCursor;
  readonly limit: number;
}

export interface CheckoutRecord {
  readonly id: string;
  readonly buyerUserId: string;
  readonly idempotencyRecordId: string;
  readonly totalMinor: number;
  readonly status: CheckoutStatus;
  readonly expiresAt: Date;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** Позиция, уже проверенная по каталогу и готовая к записи. */
export interface CreateOrderItemData {
  readonly id: string;
  readonly productId: string;
  readonly variantId: string;
  readonly titleSnapshot: string;
  readonly variantTitleSnapshot: string;
  readonly variantAttributes: Readonly<Record<string, string>>;
  readonly skuSnapshot: string | null;
  readonly coverUrlSnapshot: string | null;
  readonly unitPriceMinor: number;
  readonly qty: number;
  readonly lineTotalMinor: number;
  readonly leadTimeDays: number;
}

export interface CreateOrderData {
  readonly id: string;
  readonly number: string;
  readonly shopId: string;
  readonly status: 'PENDING_PAYMENT';
  readonly currency: string;
  readonly itemsTotalMinor: number;
  readonly shippingCostMinor: number;
  readonly totalMinor: number;
  readonly commissionRateBps: number;
  readonly platformFeeMinor: number;
  readonly sellerPayoutMinor: number;
  readonly shippingMethodId: string | null;
  readonly shippingMethodName: string;
  readonly isPickupSnapshot: boolean;
  readonly shippingAddress: unknown;
  readonly shippingNotes: string | null;
  readonly buyerContacts: BuyerContacts;
  readonly sellerContacts: SellerContacts;
  readonly items: readonly CreateOrderItemData[];
}

export interface CreateCheckoutData {
  readonly id: string;
  /** Гость (этап 6.5): `null`, email хранится в `buyerEmail`. */
  readonly buyerUserId: string | null;
  readonly buyerEmail: string | null;
  readonly idempotencyRecordId: string;
  readonly totalMinor: number;
  readonly expiresAt: Date;
  readonly orders: readonly CreateOrderData[];
}

/** Доступ гостя к заказам по magic-link (`ORD-05`, этап 6.5). */
export interface GuestOrderAccessRecord {
  readonly id: string;
  readonly checkoutId: string;
  readonly email: string;
  readonly tokenHash: string;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  readonly lastUsedAt: Date | null;
  readonly createdAt: Date;
}

export interface OrderTransitionInput {
  readonly orderId: string;
  readonly fromStatus: OrderStatus;
  readonly toStatus: OrderStatus;
  readonly actorType: ActorType;
  readonly actorId: string | null;
  readonly reason: string | null;
  readonly data?: {
    readonly paidAt?: Date;
    readonly shippedAt?: Date;
    readonly completedAt?: Date;
    readonly cancelledAt?: Date;
    readonly carrierName?: string | null;
    readonly trackingNumber?: string | null;
    readonly cancelReason?: string | null;
    readonly sellerContacts?: SellerContacts;
  };
}
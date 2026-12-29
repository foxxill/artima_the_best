/** Шаги checkout-сессии (`COM-02…COM-05`, этап 6.2). */
export const CHECKOUT_STEPS = ['CONTACT', 'SHIPPING', 'PAYMENT', 'REVIEW'] as const;
export type CheckoutStep = (typeof CHECKOUT_STEPS)[number];

export const CHECKOUT_SESSION_STATUSES = ['OPEN', 'COMPLETED', 'CANCELLED', 'EXPIRED'] as const;
export type CheckoutSessionStatus = (typeof CHECKOUT_SESSION_STATUSES)[number];

/** Адрес доставки сессии: упрощённый справочник `ST-16` (строка, город, регион). */
export interface CheckoutAddress {
  readonly line: string;
  readonly city: string | null;
  readonly region: string | null;
}

/** Выбранный метод доставки бренда: `methodId` из профиля или `legacy:<shop>:<code>`. */
export interface CheckoutShippingChoice {
  readonly shopId: string;
  readonly methodId: string;
  readonly address: string | null;
}

/** Обязательные согласия (`CRT-15`): оферта и обработка персональных данных. */
export interface CheckoutConsents {
  readonly offer: boolean;
  readonly privacy: boolean;
}

export interface CheckoutTotals {
  readonly itemsMinor: number;
  readonly shippingMinor: number;
  readonly taxMinor: number;
  readonly totalMinor: number;
}

export interface CheckoutSessionRecord {
  readonly id: string;
  readonly buyerUserId: string;
  readonly status: CheckoutSessionStatus;
  readonly step: CheckoutStep;
  readonly contactName: string | null;
  readonly contactPhone: string | null;
  readonly notes: string | null;
  readonly address: CheckoutAddress | null;
  readonly shipping: readonly CheckoutShippingChoice[];
  readonly paymentMethod: string | null;
  readonly totals: CheckoutTotals | null;
  readonly consents: CheckoutConsents;
  readonly expiresAt: Date;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CreateCheckoutSessionData {
  readonly buyerUserId: string;
  readonly expiresAt: Date;
}

export interface UpdateCheckoutSessionData {
  readonly step?: CheckoutStep;
  readonly contactName?: string | null;
  readonly contactPhone?: string | null;
  readonly notes?: string | null;
  readonly address?: CheckoutAddress | null;
  readonly shipping?: readonly CheckoutShippingChoice[];
  readonly paymentMethod?: string | null;
  readonly totals?: CheckoutTotals | null;
  readonly consents?: CheckoutConsents;
}

/** Обязательные согласия по умолчанию: до подтверждения оба выключены. */
export const EMPTY_CONSENTS: CheckoutConsents = { offer: false, privacy: false };

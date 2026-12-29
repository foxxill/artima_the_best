/**
 * Резерв живёт 15 минут — столько же, сколько окно оплаты заказа (§8.4).
 * В checkout TTL всегда приходит из `PAYMENT_TTL_MINUTES`; константа — только fallback.
 */
export const RESERVATION_TTL_MS = 15 * 60 * 1000;

export interface ReserveItem {
  readonly variantId: string;
  /** Заказа ещё нет, пока резерв держит checkout-сессия (этап 6.3). */
  readonly orderId?: string | null;
  readonly orderItemId?: string | null;
  readonly qty: number;
  /** Вид резерва (этап 6.3): `EXCLUSIVE` — единственный экземпляр. */
  readonly kind?: ReservationKind;
  /** Сессия checkout, создавшая резерв до появления заказов (этап 6.3). */
  readonly checkoutSessionId?: string | null;
}

/** Вид резерва: мягкий на время оплаты или эксклюзивный для единственного экземпляра. */
export type ReservationKind = 'SOFT' | 'EXCLUSIVE';

/** Резерв, созданный сессией checkout: статус показывается в `GET …/review`. */
export interface SessionReservation {
  readonly variantId: string;
  readonly qty: number;
  readonly kind: ReservationKind;
  readonly status: 'ACTIVE' | 'COMMITTED' | 'RELEASED' | 'EXPIRED';
  readonly expiresAt: Date;
}

export interface AdjustStockInput {
  /** `null` — переключить вариант в безлимит (изготовление на заказ). */
  readonly stockQty: number | null;
  readonly note: string | null;
}

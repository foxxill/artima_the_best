/** Резерв живёт 30 минут — столько же, сколько окно оплаты заказа (§8.4). */
export const RESERVATION_TTL_MS = 30 * 60 * 1000;

export interface ReserveItem {
  readonly variantId: string;
  readonly orderId: string;
  readonly orderItemId: string;
  readonly qty: number;
}

export interface AdjustStockInput {
  /** `null` — переключить вариант в безлимит (изготовление на заказ). */
  readonly stockQty: number | null;
  readonly note: string | null;
}

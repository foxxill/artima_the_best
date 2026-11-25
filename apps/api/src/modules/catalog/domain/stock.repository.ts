import type { ProductVariant } from './product.entity.js';
import type { AdjustStockInput, ReserveItem } from './stock.entity.js';

export abstract class StockRepository {
  /**
   * Остаток меняется вместе с `StockMovement` в одной транзакции.
   * CHECK в БД защищает от «безлимита при активном резерве» и от остатка ниже резерва;
   * инфраструктура переводит нарушение в `409 MTO_WITH_ACTIVE_RESERVATIONS` / `STOCK_BELOW_RESERVED`.
   */
  abstract adjustStock(variantId: string, input: AdjustStockInput): Promise<ProductVariant>;

  /**
   * Атомарный резерв: `UPDATE … WHERE stockQty IS NULL OR stockQty - reservedQty >= qty`.
   * Ноль обновлённых строк — `409 OUT_OF_STOCK`.
   */
  abstract reserve(items: readonly ReserveItem[]): Promise<void>;

  /** Оплата: списывает `stockQty` и `reservedQty`, пишет `StockMovement(ORDER_PAID)`. Идемпотентно. */
  abstract commitReservation(orderId: string): Promise<void>;

  /** Отмена: возвращает только `reservedQty`, остаток не менялся. Идемпотентно. */
  abstract releaseReservation(orderId: string): Promise<void>;
}

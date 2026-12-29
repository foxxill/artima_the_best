import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { ProductVariant } from './product.entity.js';
import type { AdjustStockInput, ReserveItem, SessionReservation } from './stock.entity.js';

export abstract class StockRepository {
  /**
   * Остаток меняется вместе с `StockMovement` в одной транзакции.
   * CHECK в БД защищает от «безлимита при активном резерве» и от остатка ниже резерва;
   * инфраструктура переводит нарушение в `409 MTO_WITH_ACTIVE_RESERVATIONS` / `STOCK_BELOW_RESERVED`.
   * `tx` — чтобы правка остатка и обновление проекции поиска попали в одну транзакцию.
   */
  abstract adjustStock(
    variantId: string,
    input: AdjustStockInput,
    tx?: DbTransaction,
  ): Promise<ProductVariant>;

  /**
   * Атомарный резерв: `UPDATE … WHERE stockQty IS NULL OR stockQty - reservedQty >= qty`.
   * Ноль обновлённых строк — `409 OUT_OF_STOCK`. MTO-вариант тоже получает строку
   * резерва (с `qty`), но без изменения `reservedQty`: иначе `salesCount` не вырастет.
   * `ttlMs` — окно оплаты; по умолчанию совпадает с `PAYMENT_TTL_MINUTES`.
   * Возвращает id товаров, затронутых резервом, для обновления проекции поиска.
   */
  abstract reserve(
    items: readonly ReserveItem[],
    tx?: DbTransaction,
    ttlMs?: number,
  ): Promise<readonly string[]>;

  /**
   * Оплата: списывает `stockQty` и `reservedQty`, пишет `StockMovement(ORDER_PAID)`,
   * увеличивает `Product.salesCount`. Идемпотентно. Возвращает id товаров.
   */
  abstract commitReservation(orderId: string, tx?: DbTransaction): Promise<readonly string[]>;

  /**
   * Отмена до оплаты: возвращает только `reservedQty`, остаток не менялся.
   * Идемпотентно. Возвращает id товаров.
   */
  abstract releaseReservation(orderId: string, tx?: DbTransaction): Promise<readonly string[]>;

  /**
   * Отмена после оплаты: возвращает `stockQty`, пишет `StockMovement(ORDER_CANCELLED)`
   * и уменьшает `salesCount`. Работает только с `COMMITTED`-резервами, идемпотентно.
   */
  abstract restock(orderId: string, tx?: DbTransaction): Promise<readonly string[]>;

  /**
   * Освобождает `ACTIVE`-резервы с истёкшим `expiresAt` и помечает их `EXPIRED`.
   * Нужен как страховка от потерянных резервов, даже если заказ уже не PENDING.
   */
  abstract releaseExpiredReservations(limit: number, tx?: DbTransaction): Promise<readonly string[]>;

  /**
   * Ручные пополнения остатка за окно (лента уведомлений, этап 4 «Кабинеты v1»):
   * только `MANUAL_ADJUSTMENT` с `delta > 0` и видимым товаром, сначала новые.
   * Возврат остатка после отмены заказа (`ORDER_CANCELLED`) сюда не входит: это не
   * «снова в наличии», а отмена чужой покупки (ADR-0004).
   */
  abstract listManualRestocks(since: Date, limit: number): Promise<RestockedStockRow[]>;

  /**
   * Снятие резервов checkout-сессии (этап 6.3): возвращает `reservedQty` и
   * помечает строки `RELEASED`. Идемпотентно, возвращает id товаров.
   */
  abstract releaseSessionReservations(
    checkoutSessionId: string,
    tx?: DbTransaction,
  ): Promise<readonly string[]>;

  /** Резервы сессии для `GET /api/checkout/session/review` (этап 6.3). */
  abstract listSessionReservations(checkoutSessionId: string): Promise<SessionReservation[]>;
}

/** Строка восстановления остатка: товар и момент ручного пополнения. */
export interface RestockedStockRow {
  readonly productId: string;
  readonly restockedAt: Date;
}


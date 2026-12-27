import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type {
  AdminOrderCursor,
  AdminOrderListQuery,
  AdminOrderSummary,
  CreateCheckoutData,
  OrderDetails,
  OrderRecord,
  OrderStatus,
  OrderTransitionInput,
} from './order.entity.js';

/** Последняя полученная покупка товара: по ней `reviews` разрешает отзыв. */
export interface CompletedPurchase {
  readonly orderId: string;
  readonly shopId: string;
}

/**
 * Событие статуса заказа для покупателя (лента уведомлений, этап 4 «Кабинеты v1»).
 * Берутся только действия продавца и системы: свой checkout и свою оплату покупатель
 * не должен видеть как новость.
 */
export interface BuyerOrderEvent {
  readonly orderId: string;
  readonly number: string;
  readonly toStatus: OrderStatus;
  readonly createdAt: Date;
}

/** Оплата заказа в мастерской: вход уведомления `newOrder` (этап 4 «Кабинеты v1»). */
export interface ShopOrderEvent {
  readonly orderId: string;
  readonly number: string;
  readonly paidAt: Date;
  readonly totalMinor: number;
}

export abstract class OrderRepository {
  /** Глобальный номер из `orders.order_number_seq`; год добавляет реализация. */
  abstract nextNumber(tx?: DbTransaction): Promise<string>;

  abstract createCheckout(data: CreateCheckoutData, tx?: DbTransaction): Promise<void>;

  abstract completeCheckout(checkoutId: string, tx?: DbTransaction): Promise<void>;

  abstract findById(orderId: string): Promise<OrderDetails | null>;

  abstract listByBuyer(buyerUserId: string): Promise<OrderDetails[]>;

  abstract listByShop(shopId: string): Promise<OrderDetails[]>;

  /** Список всех заказов площадки для админки (этап 6 «Демо v2»), keyset `createdAt DESC, id`. */
  abstract listForAdmin(
    query: AdminOrderListQuery,
  ): Promise<{ readonly items: AdminOrderSummary[]; readonly nextCursor: AdminOrderCursor | null }>;

  /**
   * Последний `COMPLETED`-заказ покупателя с этим товаром: `completedAt DESC
   * NULLS LAST`, затем `createdAt DESC`. Гость или неподтверждённая покупка — `null`.
   */
  abstract findCompletedPurchase(
    buyerUserId: string,
    productId: string,
  ): Promise<CompletedPurchase | null>;

  /**
   * Неоплаченный заказ покупателя, в котором есть хотя бы один из вариантов:
   * защита от повторного checkout, пока предыдущий заказ ждёт оплаты.
   */
  abstract findPendingByBuyerAndVariants(
    buyerUserId: string,
    variantIds: readonly string[],
  ): Promise<{ orderId: string; number: string } | null>;

  /**
   * Условный `UPDATE … WHERE id = $1 AND status = $2`: гонка двух переходов
   * возвращает `false`, а не перезаписывает статус. История пишется в той же транзакции.
   */
  abstract transition(input: OrderTransitionInput, tx?: DbTransaction): Promise<boolean>;

  abstract listExpiredPending(before: Date): Promise<OrderRecord[]>;

  /**
   * История статусов заказов покупателя за окно (лента уведомлений, этап 4
   * «Кабинеты v1»): только действия не покупателя, сначала новые.
   */
  abstract listBuyerHistorySince(
    buyerUserId: string,
    since: Date,
    limit: number,
  ): Promise<BuyerOrderEvent[]>;

  /** Оплаченные заказы мастерской за окно: вход уведомления `newOrder`. */
  abstract listShopPaymentsSince(
    shopId: string,
    since: Date,
    limit: number,
  ): Promise<ShopOrderEvent[]>;

  /** Maintenance: удаляет старые `Checkout` без заказов. Только схема `orders`. */
  abstract deleteOrphanCheckoutsBefore(before: Date, limit: number): Promise<number>;

  /**
   * Есть ли у товара хотя бы одна позиция в заказах (этап 2.5): такой товар не удаляется,
   * а архивируется — `409 PRODUCT_HAS_ORDERS`. Отменённые заказы тоже считаются.
   */
  abstract hasOrdersForProduct(productId: string): Promise<boolean>;
}
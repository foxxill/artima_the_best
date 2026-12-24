import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type {
  AdminOrderCursor,
  AdminOrderListQuery,
  AdminOrderSummary,
  CreateCheckoutData,
  OrderDetails,
  OrderRecord,
  OrderTransitionInput,
} from './order.entity.js';

/** Последняя полученная покупка товара: по ней `reviews` разрешает отзыв. */
export interface CompletedPurchase {
  readonly orderId: string;
  readonly shopId: string;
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

  /** Maintenance: удаляет старые `Checkout` без заказов. Только схема `orders`. */
  abstract deleteOrphanCheckoutsBefore(before: Date, limit: number): Promise<number>;
}
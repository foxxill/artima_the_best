/**
 * Контракт «есть ли у товара заказы» (этап 2.5). Живёт в kernel, а не в модуле `orders`:
 * порт нужен `catalog` при удалении черновика, а импорт `orders` дал бы цикл —
 * `orders` уже читает `catalog` (`CatalogService.commit/restock/reserve`).
 *
 * Реализация — `orders.ProductOrdersService`, регистрация — глобальный `OrdersPortsModule`
 * (по образцу `PaymentsModule`).
 */
export abstract class ProductOrdersPort {
  /** `true` — у товара есть хотя бы одна позиция в заказе (в том числе отменённом). */
  abstract hasOrders(productId: string): Promise<boolean>;
}

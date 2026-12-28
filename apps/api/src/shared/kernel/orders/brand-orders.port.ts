/**
 * Контракт «сводка заказов бренда» для Brand 360 (этап 3.2, `ADM-05`). Живёт в kernel,
 * а не в модуле `orders`: порт нужен `shops`, а импорт `orders` дал бы цикл —
 * `orders` уже читает `shops` (`ShopsService`).
 *
 * Реализация — `orders.BrandOrdersService`, регистрация — глобальный `OrdersPortsModule`.
 */
export interface BrandOrderStats {
  readonly total: number;
  /** Заказы, которые были оплачены (в том числе отправленные и полученные). */
  readonly paid: number;
  /** Сумма оплаченных заказов, целые копейки. */
  readonly gmvMinor: number;
  readonly lastOrderAt: Date | null;
}

export abstract class BrandOrdersPort {
  abstract orderStats(shopId: string): Promise<BrandOrderStats>;

  /**
   * Открытые заказы бренда (этап 3.6, `STF-66`, `E-08`): ещё не завершены и не отменены.
   * Закрытие бренда ждёт, пока их не останется — либо 0.
   */
  abstract openOrdersCount(shopId: string): Promise<number>;
}

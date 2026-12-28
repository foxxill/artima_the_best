/**
 * Контракт «сводка товаров бренда» для Brand 360 (этап 3.2, `ADM-05`). Живёт в kernel,
 * а не в модуле `catalog`: порт нужен `shops`, а импорт `catalog` дал бы цикл —
 * `catalog` уже читает `shops` (`ShopsService`).
 *
 * Реализация — `catalog.BrandCatalogService`, регистрация — глобальный `CatalogPortsModule`
 * (по образцу `OrdersPortsModule`).
 */
export interface BrandProductStats {
  readonly total: number;
  readonly published: number;
  readonly draft: number;
  readonly archived: number;
  /** Скрытые модератором товары (в любом статусе). */
  readonly hidden: number;
}

export abstract class BrandCatalogPort {
  abstract productStats(shopId: string): Promise<BrandProductStats>;
}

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

/** Товар мини-витрины бренда (`PUB-07`, `PUB-14`, этап 4.5). */
export interface BrandShowcaseProduct {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly priceFromMinor: number;
  readonly imageUrl: string | null;
}

/** Категория, в которой у бренда есть опубликованные товары (фильтр директории). */
export interface BrandCategoryRef {
  readonly slug: string;
  readonly name: string;
}

export abstract class BrandCatalogPort {
  abstract productStats(shopId: string): Promise<BrandProductStats>;

  /** Мини-витрины брендов: последние опубликованные товары, до `limit` на бренд. */
  abstract brandShowcase(
    shopIds: readonly string[],
    limit: number,
  ): Promise<ReadonlyMap<string, readonly BrandShowcaseProduct[]>>;

  /** Категории опубликованных товаров брендов: фильтр директории по категории (`CAT-15`). */
  abstract brandCategories(
    shopIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly BrandCategoryRef[]>>;
}

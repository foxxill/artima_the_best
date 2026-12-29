/**
 * Контракт «опубликованные подборки для секции поиска» (этап 5.1, `AI-F21`):
 * `search` показывает подборки в выдаче, но импортировать `editorial` не может —
 * `editorial` уже читает `catalog`, а `catalog` импортирует `search` (цикл).
 *
 * Реализация — `editorial.CollectionSearchService`, регистрация — `EditorialPortsModule`.
 */
export interface SearchCollectionHit {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly coverUrl: string | null;
}

export abstract class CollectionSearchPort {
  /** Опубликованные подборки с обложкой; скрытые товары в состав не входят. */
  abstract listPublished(): Promise<SearchCollectionHit[]>;
}

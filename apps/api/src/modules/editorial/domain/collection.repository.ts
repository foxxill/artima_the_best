import type {
  CollectionStatus,
  CollectionWithItems,
  CreateCollectionData,
  UpdateCollectionData,
} from './collection.entity.js';

export abstract class CollectionRepository {
  /** Опубликованные подборки: `position`, затем `createdAt`. */
  abstract listPublished(): Promise<CollectionWithItems[]>;

  /** Только `PUBLISHED`: черновик для публики не существует (`404`). */
  abstract findPublishedBySlug(slug: string): Promise<CollectionWithItems | null>;

  /** Первая опубликованная подборка с товаром: метка редакции на PDP (`PDP-22`). */
  abstract findPublishedByProduct(productId: string): Promise<CollectionWithItems | null>;

  /** Все подборки для админки, включая черновики. */
  abstract listAll(): Promise<CollectionWithItems[]>;

  abstract findById(id: string): Promise<CollectionWithItems | null>;

  /** Занят ли адрес: по нему сервис подбирает свободный `slug` из названия. */
  abstract existsBySlug(slug: string): Promise<boolean>;

  /** Занятый `slug` — `409 COLLECTION_SLUG_TAKEN`. */
  abstract create(data: CreateCollectionData): Promise<CollectionWithItems>;

  /** `null` — подборки нет. */
  abstract update(
    id: string,
    data: UpdateCollectionData,
  ): Promise<CollectionWithItems | null>;

  /** Полная замена состава в транзакции; `position` = индекс массива. */
  abstract replaceItems(
    id: string,
    productIds: readonly string[],
  ): Promise<CollectionWithItems | null>;

  /** Смена статуса и `publishedAt` одной записью; `null` — подборки нет. */
  abstract setStatus(
    id: string,
    status: CollectionStatus,
    publishedAt: Date | null,
  ): Promise<CollectionWithItems | null>;
}
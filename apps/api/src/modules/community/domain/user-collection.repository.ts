import type { UserCollectionRow } from './user-collection.entity.js';

/**
 * Персональные подборки покупателя (этап 3 «Кабинеты v1»). Каждый запрос ограничен
 * `userId`, поэтому чужая подборка неотличима от несуществующей (`404`); видимость
 * товаров проверяет сервис через `catalog`, строки хранят только id.
 */
export abstract class UserCollectionRepository {
  /** Порядок `updatedAt DESC, id DESC`, состав — по `position`. */
  abstract listByUser(userId: string): Promise<UserCollectionRow[]>;

  /** `null` — подборки нет или она чужая. */
  abstract findById(userId: string, id: string): Promise<UserCollectionRow | null>;

  abstract countByUser(userId: string): Promise<number>;

  abstract create(
    userId: string,
    data: { readonly title: string; readonly description: string | null },
  ): Promise<UserCollectionRow>;

  /** `null` — подборки нет; `description: null` очищает описание. */
  abstract update(
    userId: string,
    id: string,
    patch: { readonly title?: string; readonly description?: string | null },
  ): Promise<UserCollectionRow | null>;

  /** `false` — подборки нет; товары уходят каскадом. */
  abstract remove(userId: string, id: string): Promise<boolean>;

  /** Полная замена состава: `position` = индекс массива. */
  abstract replaceItems(
    userId: string,
    id: string,
    productIds: readonly string[],
  ): Promise<UserCollectionRow | null>;

  /** Добавление в конец; повтор для уже добавленного товара — без изменений. */
  abstract addItem(
    userId: string,
    id: string,
    productId: string,
  ): Promise<UserCollectionRow | null>;

  /** Удаление отсутствующего товара не ошибка; `null` — подборки нет. */
  abstract removeItem(
    userId: string,
    id: string,
    productId: string,
  ): Promise<UserCollectionRow | null>;
}

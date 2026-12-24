/**
 * Избранное и подписки покупателя (этап 8 «Демо v1»). Строки хранят только
 * межмодульные ссылки: видимость товара и бренда проверяет сервис через
 * `catalog` и `shops` (MVP §4).
 */
export abstract class CommunityRepository {
  /** id избранных товаров: сначала добавленные позже. */
  abstract listFavoriteProductIds(userId: string): Promise<string[]>;

  /** Повторное добавление идемпотентно: пара `userId + productId` уникальна. */
  abstract addFavorite(userId: string, productId: string): Promise<void>;

  /** Удаление отсутствующей записи — не ошибка. */
  abstract removeFavorite(userId: string, productId: string): Promise<void>;

  /** id брендов в избранном у покупателя: сначала подписанные позже. */
  abstract listFollowedShopIds(userId: string): Promise<string[]>;

  /** Повторная подписка идемпотентна: пара `userId + shopId` уникальна. */
  abstract addFollow(userId: string, shopId: string): Promise<void>;

  /** Отписка от бренда, на который покупатель не подписан, — не ошибка. */
  abstract removeFollow(userId: string, shopId: string): Promise<void>;
}

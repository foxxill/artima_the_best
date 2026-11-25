import type {
  AddCartItemData,
  CartAvailabilityPatch,
  CartRecord,
} from './cart.entity.js';

export abstract class CartRepository {
  abstract findByUserId(userId: string): Promise<CartRecord | null>;

  /**
   * Добавляет позицию или увеличивает количество существующей.
   * Внутри транзакции блокирует строку корзины: два параллельных добавления
   * не должны потерять единицу или обойти лимит 10.
   */
  abstract addItem(userId: string, item: AddCartItemData): Promise<void>;

  /** `false` — позиции нет или она принадлежит другому пользователю. */
  abstract updateQty(userId: string, itemId: string, qty: number): Promise<boolean>;

  /** `false` — позиции нет или она принадлежит другому пользователю. */
  abstract removeItem(userId: string, itemId: string): Promise<boolean>;

  abstract clear(userId: string): Promise<void>;

  /** Удаляет только перечисленные позиции своей корзины (после оплаты). */
  abstract removeItems(userId: string, itemIds: readonly string[]): Promise<number>;

  /** Сохраняет пересчитанный флаг доступности; позиция остаётся в корзине. */
  abstract updateAvailability(userId: string, patches: readonly CartAvailabilityPatch[]): Promise<void>;
}
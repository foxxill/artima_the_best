import type {
  AddCartItemData,
  CartAvailabilityPatch,
  CartOwner,
  CartPricePatch,
  CartRecord,
  MergeCartItem,
} from './cart.entity.js';

export abstract class CartRepository {
  /** Корзина владельца: вошедшего или гостя (просроченная гостевая не возвращается). */
  abstract findByOwner(owner: CartOwner): Promise<CartRecord | null>;

  /**
   * Добавляет позицию или увеличивает количество существующей.
   * Внутри транзакции блокирует строку корзины: два параллельных добавления
   * не должны потерять единицу или обойти лимит 10.
   */
  abstract addItem(owner: CartOwner, item: AddCartItemData): Promise<void>;

  /** `false` — позиции нет или она принадлежит другому владельцу. */
  abstract updateQty(owner: CartOwner, itemId: string, qty: number): Promise<boolean>;

  /** `false` — позиции нет или она принадлежит другому владельцу. */
  abstract removeItem(owner: CartOwner, itemId: string): Promise<boolean>;

  abstract clear(owner: CartOwner): Promise<void>;

  /** Удаляет только перечисленные позиции своей корзины (после оплаты). */
  abstract removeItems(userId: string, itemIds: readonly string[]): Promise<number>;

  /** То же для гостевой корзины (этап 6.5): после оплаты позиции уходят из `GuestCart`. */
  abstract removeItemsForOwner(owner: CartOwner, itemIds: readonly string[]): Promise<number>;

  /** Сохраняет пересчитанный флаг доступности; позиция остаётся в корзине. */
  abstract updateAvailability(
    owner: CartOwner,
    patches: readonly CartAvailabilityPatch[],
  ): Promise<void>;

  /** Обновляет снимок текущей цены после валидации (`CRT-03`). */
  abstract updatePriceSnapshots(
    owner: CartOwner,
    patches: readonly CartPricePatch[],
  ): Promise<void>;

  /**
   * Подтверждение новых цен (`E-04`): `priceMinorAdded` становится равным снимку.
   * `itemIds === null` — подтвердить все позиции. Возвращает число позиций.
   */
  abstract confirmPrices(owner: CartOwner, itemIds: readonly string[] | null): Promise<number>;

  /**
   * Слияние гостевой корзины в пользовательскую (`CRT-05`): дубли суммируются
   * в пределах `maxQty`, гостевая корзина удаляется. Возвращает число позиций.
   */
  abstract mergeGuestIntoUser(
    userId: string,
    guestTokenHash: string,
    plan: readonly MergeCartItem[],
  ): Promise<number>;
}
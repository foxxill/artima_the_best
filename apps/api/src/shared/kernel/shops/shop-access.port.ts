/**
 * Доступ пользователя к кабинету бренда (этап 3.4, PRODUCT_MAP §4.10). Порт живёт в
 * kernel: гарды и чужие модули (`catalog`, `orders`, `reviews`) проверяют права, не
 * импортируя `shops` — иначе получился бы цикл `shops → catalog → shops`.
 *
 * Матрица «роль × действие» — в домене `shops` (`shop-permissions.ts`); реализация
 * порта (`ShopAccessService`) знает и владельца (`Shop.ownerUserId`), и участников.
 */
export type ShopAccessLevel = 'FULL' | 'READ';

export interface ShopAccess {
  readonly shopId: string;
  /** Код роли команды: `SHOP_OWNER`, `SHOP_ADMIN`, `SHOP_CATALOG`… */
  readonly role: string;
}

export abstract class ShopAccessResolver {
  /** Роль пользователя в бренде: владелец или участник; `null` — бренда нет. */
  abstract resolve(userId: string): Promise<ShopAccess | null>;

  /**
   * Проверка права на действие: `404 SHOP_NOT_FOUND`, если бренда нет, и
   * `403 ROLE_REQUIRED`, если роль не даёт нужного уровня доступа.
   */
  abstract require(userId: string, action: string, level: ShopAccessLevel): Promise<ShopAccess>;
}
import type { CreateShopData, Shop, UpdateShopPatch } from './shop.entity.js';

export abstract class ShopRepository {
  abstract findBySlug(slug: string): Promise<Shop | null>;
  abstract findByOwnerId(ownerUserId: string): Promise<Shop | null>;
  abstract findByIds(ids: readonly string[]): Promise<Shop[]>;

  /** Витринные мастерские: `ACTIVE` и не скрытые. Нужны `catalog` вместо чтения `shops.*` напрямую. */
  abstract findActiveIds(): Promise<string[]>;

  /** Конфликт уникальности приходит доменной ошибкой: `SLUG_TAKEN` или `SHOP_ALREADY_EXISTS`. */
  abstract create(data: CreateShopData): Promise<Shop>;

  /** `null` — мастерской нет. */
  abstract update(id: string, patch: UpdateShopPatch): Promise<Shop | null>;
}

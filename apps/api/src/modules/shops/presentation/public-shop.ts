import type { Shop } from '../domain/shop.entity.js';

/** Публичная витрина бренда: без владельца, контактов и служебных полей. */
export interface PublicShop {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string | null;
  readonly city: string | null;
  readonly logoUrl: string | null;
  readonly returnPolicy: string | null;
  readonly shippingPriceMinor: number;
  readonly pickupAvailable: boolean;
}

/**
 * Урезает `Shop` до публичных полей. Применять только в контроллере `GET /shops/:slug`:
 * `catalog` и `orders` работают с полным `Shop` через `ShopsService`.
 */
export function toPublicShop(shop: Shop): PublicShop {
  return {
    id: shop.id,
    slug: shop.slug,
    name: shop.name,
    description: shop.description,
    city: shop.city,
    logoUrl: shop.logoUrl,
    returnPolicy: shop.returnPolicy,
    shippingPriceMinor: shop.shippingPriceMinor,
    pickupAvailable: shop.pickupAvailable,
  };
}

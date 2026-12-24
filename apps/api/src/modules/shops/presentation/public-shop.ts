import type { Shop } from '../domain/shop.entity.js';

/** Публичная витрина бренда: без владельца, контактов и служебных полей. */
export interface PublicShop {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly description: string | null;
  /** Пространство бренда (этап 5 «Демо v1»). */
  readonly story: string | null;
  readonly specialization: string | null;
  readonly productionInfo: string | null;
  readonly productionTerms: string | null;
  readonly websiteUrl: string | null;
  readonly coverUrl: string | null;
  readonly socialLinks: readonly string[];
  readonly city: string | null;
  readonly logoUrl: string | null;
  readonly returnPolicy: string | null;
  readonly shippingPriceMinor: number;
  readonly pickupAvailable: boolean;
}

/**
 * Урезает `Shop` до публичных полей. Применять только в контроллере: `catalog` и
 * `orders` работают с полным `Shop` через `ShopsService`.
 */
export function toPublicShop(shop: Shop): PublicShop {
  return {
    id: shop.id,
    slug: shop.slug,
    name: shop.name,
    description: shop.description,
    story: shop.story,
    specialization: shop.specialization,
    productionInfo: shop.productionInfo,
    productionTerms: shop.productionTerms,
    websiteUrl: shop.websiteUrl,
    coverUrl: shop.coverUrl,
    socialLinks: shop.socialLinks,
    city: shop.city,
    logoUrl: shop.logoUrl,
    returnPolicy: shop.returnPolicy,
    shippingPriceMinor: shop.shippingPriceMinor,
    pickupAvailable: shop.pickupAvailable,
  };
}

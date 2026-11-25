import type { ListingCursor } from './listing-cursor.js';

export type ProductStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

export interface ProductVariant {
  readonly id: string;
  readonly productId: string;
  readonly title: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly priceMinor: number;
  /** `null` — безлимит (изготовление на заказ). */
  readonly stockQty: number | null;
  readonly reservedQty: number;
  readonly version: number;
  readonly isDefault: boolean;
  readonly isActive: boolean;
  readonly leadTimeDays: number | null;
}

export interface Product {
  readonly id: string;
  readonly shopId: string;
  readonly categoryId: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly materials: readonly string[];
  readonly tags: readonly string[];
  readonly imageUrls: readonly string[];
  readonly status: ProductStatus;
  readonly isHidden: boolean;
  readonly publishedAt: Date | null;
  readonly priceFromMinor: number;
  readonly leadTimeDays: number | null;
  readonly salesCount: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ProductWithVariants extends Product {
  readonly variants: readonly ProductVariant[];
}

/** Строка листинга: только то, что нужно карточке в сетке. */
export interface ProductListItem {
  readonly id: string;
  readonly shopId: string;
  readonly shopSlug: string;
  readonly shopName: string;
  readonly slug: string;
  readonly title: string;
  readonly priceFromMinor: number;
  readonly imageUrls: readonly string[];
  readonly publishedAt: Date;
}

/**
 * Строка запроса листинга: `catalog` не джойнит `shops."Shop"` (MVP §4 — чужие таблицы
 * читает только `search`), поэтому данные мастерской добавляются сервисом.
 */
export interface ProductListRow {
  readonly id: string;
  readonly shopId: string;
  readonly slug: string;
  readonly title: string;
  readonly priceFromMinor: number;
  readonly imageUrls: readonly string[];
  readonly publishedAt: Date;
}

export interface ProductListPage {
  readonly rows: readonly ProductListRow[];
  readonly nextCursor: string | null;
}

export interface ProductPage {
  readonly items: readonly ProductListItem[];
  readonly nextCursor: string | null;
}

export interface ProductListQuery {
  readonly categoryPath?: string;
  /** Только эти мастерские: витринные (`listActiveShopIds`) или одна выбранная. */
  readonly shopIds: readonly string[];
  readonly minPriceMinor?: number;
  readonly maxPriceMinor?: number;
  readonly inStock: boolean;
  readonly cursor?: ListingCursor;
  readonly limit: number;
}

/** Вариант для корзины и checkout: цена и доступное количество на текущий момент. */
export interface SellableVariant {
  readonly variantId: string;
  readonly productId: string;
  readonly shopId: string;
  readonly title: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly productTitle: string;
  readonly productSlug: string;
  readonly coverUrl: string | null;
  readonly priceMinor: number;
  /** `null` — безлимит. */
  readonly availableQty: number | null;
  readonly isActive: boolean;
  readonly isProductAvailable: boolean;
  readonly leadTimeDays: number | null;
  readonly productLeadTimeDays: number | null;
}

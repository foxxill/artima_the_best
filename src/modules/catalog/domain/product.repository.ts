import type {
  ProductListQuery,
  ProductPage,
  ProductWithVariants,
  SellableVariant,
} from './product.entity.js';

export interface CreateVariantData {
  readonly title: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly priceMinor: number;
  readonly stockQty: number | null;
  readonly isDefault: boolean;
  readonly leadTimeDays: number | null;
}

export interface CreateProductData {
  readonly shopId: string;
  readonly categoryId: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly materials: readonly string[];
  readonly tags: readonly string[];
  readonly imageUrls: readonly string[];
  readonly leadTimeDays: number | null;
  readonly priceFromMinor: number;
  readonly variants: readonly CreateVariantData[];
}

export interface UpdateProductData {
  readonly categoryId?: string;
  readonly title?: string;
  readonly description?: string;
  readonly materials?: readonly string[];
  readonly tags?: readonly string[];
  readonly imageUrls?: readonly string[];
  readonly leadTimeDays?: number | null;
}

export interface ProductListRow {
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

export abstract class ProductRepository {
  /**
   * Листинг одним SQL-запросом: keyset-курсор и «в наличии» (`stockQty - reservedQty > 0`)
   * на Prisma-фильтрах не выразить, поэтому здесь честный сырой запрос.
   */
  abstract listPublished(query: ProductListQuery): Promise<ProductPage>;

  abstract findByShopAndSlug(shopId: string, slug: string): Promise<ProductWithVariants | null>;
  abstract findByShopAndId(shopId: string, productId: string): Promise<ProductWithVariants | null>;
  abstract listByShop(shopId: string): Promise<ProductWithVariants[]>;

  /** Конфликты уникальности приходят доменными ошибками: `PRODUCT_SLUG_TAKEN`, `VARIANT_TITLE_DUPLICATE`. */
  abstract create(data: CreateProductData): Promise<ProductWithVariants>;

  abstract update(
    shopId: string,
    productId: string,
    data: UpdateProductData,
  ): Promise<ProductWithVariants | null>;

  abstract publish(
    shopId: string,
    productId: string,
    priceFromMinor: number,
    publishedAt: Date | null,
  ): Promise<ProductWithVariants | null>;

  abstract findSellableVariants(variantIds: readonly string[]): Promise<SellableVariant[]>;
}

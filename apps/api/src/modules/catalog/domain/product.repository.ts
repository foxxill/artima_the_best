import type {
  ProductListPage,
  ProductListQuery,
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

/**
 * Строка галереи. `url` — уже разрешённый публичный адрес: из `media` для загруженного
 * файла или внешняя ссылка. `Product.imageUrls` — проекция в этом же порядке.
 */
export interface ProductImageData {
  readonly mediaId: string | null;
  readonly externalUrl: string | null;
  readonly url: string;
  readonly position: number;
  readonly isCover: boolean;
  readonly alt: string | null;
}

export interface CreateProductData {
  readonly shopId: string;
  readonly categoryId: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly materials: readonly string[];
  readonly tags: readonly string[];
  readonly images: readonly ProductImageData[];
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
  /** `undefined` — галерея не меняется; массив заменяет её целиком. */
  readonly images?: readonly ProductImageData[];
  readonly leadTimeDays?: number | null;
}

export abstract class ProductRepository {
  /**
   * Листинг одним SQL-запросом: keyset-курсор и «в наличии» (`stockQty - reservedQty > 0`)
   * на Prisma-фильтрах не выразить, поэтому здесь честный сырой запрос.
   * Чужие таблицы не читаются: `shopIds` приходят из публичного API `shops` (MVP §4).
   */
  abstract listPublished(query: ProductListQuery): Promise<ProductListPage>;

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

import type { ProductAvailabilityMode, ProductStatus } from './product.entity.js';

/**
 * Жизненный цикл товара за пределами статусов (этап 2.5): недоступная карточка (`SYS-02`),
 * архивная страница (`PUB-30`) и автоархив единственного экземпляра после продажи.
 */

/** Минимум полей товара, нужный правилам жизненного цикла. */
export interface ProductLifecycleFields {
  readonly id: string;
  readonly slug: string;
  readonly status: ProductStatus;
  readonly publishedAt: Date | null;
  readonly moderationHiddenAt: Date | null;
  readonly availabilityMode: ProductAvailabilityMode;
  readonly salesCount: number;
}

/** То, что правилу автоархива нужно знать о вариантах: остаток и активность. */
export interface ProductLifecycleVariant {
  readonly stockQty: number | null;
  readonly reservedQty: number;
  readonly isActive: boolean;
}

/** Причина, по которой карточка отвечает `410 PRODUCT_GONE`. */
export type ProductGoneReason = 'ARCHIVED' | 'UNAVAILABLE';

/** `details` ошибки `410 PRODUCT_GONE`: витрине нужны похожие, бренд и ссылка на архив. */
export interface ProductGoneDetails {
  readonly reason: ProductGoneReason;
  /** Ссылка на архивную страницу: только у архивного товара, который был на витрине. */
  readonly archiveUrl?: string;
}

/**
 * Архивная страница (`PUB-30`): только товар, который был опубликован и не скрыт модератором.
 * Черновик, никогда не попадавший на витрину, и скрытый модератором публичной страницы не имеют.
 */
export function isArchiveVisible(
  product: Pick<ProductLifecycleFields, 'status' | 'publishedAt' | 'moderationHiddenAt'>,
): boolean {
  return (
    product.status === 'ARCHIVED' &&
    product.publishedAt !== null &&
    product.moderationHiddenAt === null
  );
}

/** Публичный адрес архивной страницы: `/archive/{slug}-{id}` (карта §9). */
export function archivePath(product: Pick<ProductLifecycleFields, 'id' | 'slug'>): string {
  return `/archive/${product.slug}-${product.id}`;
}

/** Что отдать в `details` ошибки `410 PRODUCT_GONE`. */
export function describeProductGone(product: ProductLifecycleFields): ProductGoneDetails {
  if (isArchiveVisible(product)) {
    return { reason: 'ARCHIVED', archiveUrl: archivePath(product) };
  }
  return { reason: 'UNAVAILABLE' };
}

/** Продан ли товар: `salesCount` растёт на оплате и уменьшается при отмене заказа. */
export function isProductSold(product: Pick<ProductLifecycleFields, 'salesCount'>): boolean {
  return product.salesCount > 0;
}

/**
 * Единственный экземпляр продан: режим `ONE_OF_A_KIND` и ни одного доступного варианта.
 * Правило автоархива после оплаты; то же условие в БД — `archiveSoldOutOneOfAKind`.
 */
export function isSoldOutOneOfAKind(
  product: Pick<ProductLifecycleFields, 'availabilityMode'>,
  variants: readonly ProductLifecycleVariant[],
): boolean {
  if (product.availabilityMode !== 'ONE_OF_A_KIND') {
    return false;
  }
  return !variants.some(
    (variant) =>
      variant.isActive &&
      (variant.stockQty === null || variant.stockQty - variant.reservedQty > 0),
  );
}

import type { ProductSearchSnapshot } from '../../search/index.js';
import type { ProductWithVariants } from '../domain/product.entity.js';
import type { JoinedAttributeRow } from '../domain/product-attributes.js';

/**
 * Значения словаря для проекции поиска (этап 5.1): код определения → slug'и опций.
 * Скалярные значения (`NUMBER`/`BOOL`/`TEXT`) в фильтр `attr[...]` не входят.
 */
export function toSearchAttributes(
  rows: readonly JoinedAttributeRow[],
): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const row of rows) {
    if (row.optionSlug === null) {
      continue;
    }
    const values = result[row.code] ?? [];
    if (!values.includes(row.optionSlug)) {
      values.push(row.optionSlug);
    }
    result[row.code] = values;
  }
  return result;
}

/** Снимок для `search`: `catalog` — владелец всех полей, `search` не читает `catalog.*`. */
export function toSearchSnapshot(
  product: ProductWithVariants,
  categoryPath: string,
  categoryTitle: string,
  attributes: Readonly<Record<string, readonly string[]>> = {},
): ProductSearchSnapshot {
  return {
    productId: product.id,
    shopId: product.shopId,
    categoryPath,
    categoryTitle,
    slug: product.slug,
    title: product.title,
    description: product.description,
    materials: product.materials,
    tags: product.tags,
    variants: product.variants
      .filter((variant) => variant.isActive)
      .map((variant) => ({ title: variant.title, attributes: variant.attributes })),
    attributes,
    priceFromMinor: product.priceFromMinor,
    inStock: product.variants.some(
      (variant) =>
        variant.isActive &&
        (variant.stockQty === null || variant.stockQty - variant.reservedQty > 0),
    ),
    isPublished: product.status === 'PUBLISHED',
    // Скрытый модератором товар уходит из поиска тем же полем, что и скрытый брендом.
    isHidden: product.isHidden || product.moderationHiddenAt !== null,
    salesCount: product.salesCount,
    imageCardUrls: product.imageCardUrls,
    imageThumbUrls: product.imageThumbUrls,
    publishedAt: product.publishedAt,
  };
}

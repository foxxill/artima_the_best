import { isShopStorefrontVisible, type ShopsService } from '../../shops/index.js';
import type { SearchItem, SearchRow } from '../domain/search-result.entity.js';

/**
 * Общий маппинг строки выдачи в публичный элемент. Мастерская приходит из
 * публичного API `shops`, а не JOIN-ом: `search` не читает `shops."Shop"` (MVP §4).
 * Скрытая/неактивная мастерская выкидывается и здесь — на случай гонки с фильтром.
 */
export async function toSearchItems(
  rows: readonly SearchRow[],
  shops: ShopsService,
): Promise<SearchItem[]> {
  if (rows.length === 0) {
    return [];
  }

  const shopsByIdList = await shops.getShopsByIds([...new Set(rows.map((row) => row.shopId))]);
  const shopsById = new Map(shopsByIdList.map((shop) => [shop.id, shop]));

  const items: SearchItem[] = [];
  for (const row of rows) {
    const shop = shopsById.get(row.shopId);
    if (!shop || !isShopStorefrontVisible(shop)) {
      continue;
    }
    items.push({
      id: row.productId,
      slug: row.slug,
      title: row.title,
      shopId: row.shopId,
      shopSlug: shop.slug,
      shopName: shop.name,
      priceFromMinor: row.priceFromMinor,
      imageUrls: row.imageUrls,
      imageThumbUrls: row.imageThumbUrls,
      publishedAt: row.publishedAt,
      score: row.score,
    });
  }
  return items;
}
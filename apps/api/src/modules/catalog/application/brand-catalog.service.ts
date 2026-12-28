import { Injectable } from '@nestjs/common';
import {
  BrandCatalogPort,
  type BrandCategoryRef,
  type BrandProductStats,
  type BrandShowcaseProduct,
} from '../../../shared/kernel/catalog/brand-catalog.port.js';
import { ProductRepository } from '../domain/product.repository.js';

/**
 * Адаптер kernel-порта `BrandCatalogPort` (этап 3.2): `shops` получает сводку товаров
 * бренда для Brand 360, не читая схему `catalog` и не импортируя модуль (иначе цикл).
 * С этапа 4.5 порт отдаёт и мини-витрины брендов для директории и «новых брендов».
 */
@Injectable()
export class BrandCatalogService extends BrandCatalogPort {
  constructor(private readonly products: ProductRepository) {
    super();
  }

  productStats(shopId: string): Promise<BrandProductStats> {
    return this.products.countByShop(shopId);
  }

  async brandShowcase(
    shopIds: readonly string[],
    limit: number,
  ): Promise<ReadonlyMap<string, readonly BrandShowcaseProduct[]>> {
    const rows = await this.products.listShowcaseByShopIds(shopIds, limit);
    const showcase = new Map<string, BrandShowcaseProduct[]>();
    for (const row of rows) {
      const list = showcase.get(row.shopId) ?? [];
      list.push({
        id: row.id,
        slug: row.slug,
        title: row.title,
        priceFromMinor: row.priceFromMinor,
        imageUrl: row.imageUrls[0] ?? null,
      });
      showcase.set(row.shopId, list);
    }
    return showcase;
  }

  async brandCategories(
    shopIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly BrandCategoryRef[]>> {
    const rows = await this.products.listCategoryRefsByShopIds(shopIds);
    const categories = new Map<string, BrandCategoryRef[]>();
    for (const row of rows) {
      const list = categories.get(row.shopId) ?? [];
      list.push({ slug: row.slug, name: row.name });
      categories.set(row.shopId, list);
    }
    return categories;
  }
}

import { Injectable } from '@nestjs/common';
import {
  BrandCatalogPort,
  type BrandProductStats,
} from '../../../shared/kernel/catalog/brand-catalog.port.js';
import { ProductRepository } from '../domain/product.repository.js';

/**
 * Адаптер kernel-порта `BrandCatalogPort` (этап 3.2): `shops` получает сводку товаров
 * бренда для Brand 360, не читая схему `catalog` и не импортируя модуль (иначе цикл).
 */
@Injectable()
export class BrandCatalogService extends BrandCatalogPort {
  constructor(private readonly products: ProductRepository) {
    super();
  }

  productStats(shopId: string): Promise<BrandProductStats> {
    return this.products.countByShop(shopId);
  }
}

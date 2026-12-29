import { Inject, Injectable } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../../shared/kernel/config/index.js';
import { CatalogService } from '../../catalog/index.js';
import { ShopsService, isShopStorefrontVisible } from '../../shops/index.js';
import { CollectionRepository } from '../domain/collection.repository.js';
import {
  SITEMAP_MAX_PRODUCTS,
  STATIC_SITEMAP_PATHS,
  buildRobotsTxt,
  buildSitemapXml,
  sitemapBrandPath,
  sitemapCategoryPath,
  sitemapCollectionPath,
  sitemapProductPath,
  type SitemapEntry,
} from '../domain/sitemap.js';

/**
 * `sitemap.xml` и `robots.txt` витрины (`SYSF-06`, этап 4.7): адреса собираются из БД
 * и только для того, что реально доступно публике — опубликованные товары видимых
 * брендов и категорий, бренды витрины, опубликованные подборки и статические разделы.
 * Скрытые, снятые модератором, черновики и приостановленные бренды не попадают.
 */
@Injectable()
export class SitemapService {
  constructor(
    private readonly catalog: CatalogService,
    private readonly shops: ShopsService,
    private readonly collections: CollectionRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** `GET /api/sitemap.xml`: XML по протоколу sitemaps.org. */
  async getSitemapXml(): Promise<string> {
    const entries = await this.collectEntries();
    return buildSitemapXml(this.config.WEB_PUBLIC_URL, entries);
  }

  /** `GET /api/robots.txt`: закрытые разделы и ссылка на sitemap. */
  getRobotsTxt(): string {
    return buildRobotsTxt(this.config.WEB_PUBLIC_URL);
  }

  /** Порядок блоков: статика, категории, бренды, подборки, товары. */
  private async collectEntries(): Promise<SitemapEntry[]> {
    const [categories, shops, collections] = await Promise.all([
      this.catalog.listVisibleCategories(),
      this.shops.listPublicShops(),
      this.collections.listPublished(),
    ]);
    const visibleShops = shops.filter((shop) => isShopStorefrontVisible(shop));
    const products = await this.catalog.listSitemapProducts(
      visibleShops.map((shop) => shop.id),
      SITEMAP_MAX_PRODUCTS,
    );

    const entries: SitemapEntry[] = STATIC_SITEMAP_PATHS.map((path) => ({ path }));
    for (const category of categories) {
      const path = sitemapCategoryPath(category);
      if (path) {
        entries.push({ path });
      }
    }
    for (const shop of visibleShops) {
      entries.push({ path: sitemapBrandPath(shop.slug), lastModified: shop.updatedAt });
    }
    for (const collection of collections) {
      entries.push({
        path: sitemapCollectionPath(collection.slug),
        lastModified: collection.updatedAt,
      });
    }
    for (const product of products) {
      entries.push({
        path: sitemapProductPath(product.slug, product.id),
        lastModified: product.updatedAt,
      });
    }
    return entries;
  }
}

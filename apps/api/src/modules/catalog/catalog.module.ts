import { Module } from '@nestjs/common';
import { MediaModule } from '../media/index.js';
import { SearchModule } from '../search/index.js';
import { ShopsModule } from '../shops/index.js';
import { CatalogService } from './application/catalog.service.js';
import { AdminCategoryService } from './application/admin-category.service.js';
import { AdminTaxonomyService } from './application/admin-taxonomy.service.js';
import { ProductModerationService } from './application/product-moderation.service.js';
import { SellerCatalogService } from './application/seller-catalog.service.js';
import { ProductPublishWorker } from './application/product-publish.worker.js';
import { TaxonomyService } from './application/taxonomy.service.js';
import { CategoryRepository } from './domain/category.repository.js';
import { ProductRepository } from './domain/product.repository.js';
import { StockRepository } from './domain/stock.repository.js';
import { TaxonomyRepository } from './domain/taxonomy.repository.js';
import { PrismaCategoryRepository } from './infrastructure/prisma-category.repository.js';
import { PrismaProductRepository } from './infrastructure/prisma-product.repository.js';
import { PrismaStockRepository } from './infrastructure/prisma-stock.repository.js';
import { PrismaTaxonomyRepository } from './infrastructure/prisma-taxonomy.repository.js';
import { AdminAttributesController } from './presentation/admin-attributes.controller.js';
import { AdminCategoriesController } from './presentation/admin-categories.controller.js';
import { AdminProductsController } from './presentation/admin-products.controller.js';
import { CatalogController } from './presentation/catalog.controller.js';
import { CategoriesController } from './presentation/categories.controller.js';
import { SellerCatalogController } from './presentation/seller-catalog.controller.js';
import { TaxonomyController } from './presentation/taxonomy.controller.js';

@Module({
  imports: [ShopsModule, MediaModule, SearchModule],
  controllers: [
    CatalogController,
    CategoriesController,
    SellerCatalogController,
    AdminProductsController,
    AdminCategoriesController,
    AdminAttributesController,
    TaxonomyController,
  ],
  providers: [
    CatalogService,
    AdminCategoryService,
    AdminTaxonomyService,
    ProductModerationService,
    SellerCatalogService,
    ProductPublishWorker,
    TaxonomyService,
    PrismaCategoryRepository,
    PrismaProductRepository,
    PrismaStockRepository,
    PrismaTaxonomyRepository,
    { provide: CategoryRepository, useExisting: PrismaCategoryRepository },
    { provide: ProductRepository, useExisting: PrismaProductRepository },
    { provide: StockRepository, useExisting: PrismaStockRepository },
    { provide: TaxonomyRepository, useExisting: PrismaTaxonomyRepository },
  ],
  exports: [CatalogService, ProductModerationService, TaxonomyService],
})
export class CatalogModule {}

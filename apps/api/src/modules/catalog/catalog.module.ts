import { Module } from '@nestjs/common';
import { MediaModule } from '../media/index.js';
import { SearchModule } from '../search/index.js';
import { ShopsModule } from '../shops/index.js';
import { CatalogService } from './application/catalog.service.js';
import { AdminCategoryService } from './application/admin-category.service.js';
import { ProductModerationService } from './application/product-moderation.service.js';
import { SellerCatalogService } from './application/seller-catalog.service.js';
import { ProductPublishWorker } from './application/product-publish.worker.js';
import { CategoryRepository } from './domain/category.repository.js';
import { ProductRepository } from './domain/product.repository.js';
import { StockRepository } from './domain/stock.repository.js';
import { PrismaCategoryRepository } from './infrastructure/prisma-category.repository.js';
import { PrismaProductRepository } from './infrastructure/prisma-product.repository.js';
import { PrismaStockRepository } from './infrastructure/prisma-stock.repository.js';
import { AdminCategoriesController } from './presentation/admin-categories.controller.js';
import { AdminProductsController } from './presentation/admin-products.controller.js';
import { CatalogController } from './presentation/catalog.controller.js';
import { CategoriesController } from './presentation/categories.controller.js';
import { SellerCatalogController } from './presentation/seller-catalog.controller.js';

@Module({
  imports: [ShopsModule, MediaModule, SearchModule],
  controllers: [
    CatalogController,
    CategoriesController,
    SellerCatalogController,
    AdminProductsController,
    AdminCategoriesController,
  ],
  providers: [
    CatalogService,
    AdminCategoryService,
    ProductModerationService,
    SellerCatalogService,
    ProductPublishWorker,
    PrismaCategoryRepository,
    PrismaProductRepository,
    PrismaStockRepository,
    { provide: CategoryRepository, useExisting: PrismaCategoryRepository },
    { provide: ProductRepository, useExisting: PrismaProductRepository },
    { provide: StockRepository, useExisting: PrismaStockRepository },
  ],
  exports: [CatalogService, ProductModerationService],
})
export class CatalogModule {}

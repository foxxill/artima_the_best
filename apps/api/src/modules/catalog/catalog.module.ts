import { Module } from '@nestjs/common';
import { DeliveryEstimator, StubDeliveryEstimator } from '../../shared/kernel/logistics/delivery-estimate.js';
import { MediaModule } from '../media/index.js';
import { SearchModule } from '../search/index.js';
import { ShopsModule } from '../shops/index.js';
import { CatalogService } from './application/catalog.service.js';
import { AdminCategoryService } from './application/admin-category.service.js';
import { AdminTaxonomyService } from './application/admin-taxonomy.service.js';
import { ProductModerationService } from './application/product-moderation.service.js';
import { ProductReviewService } from './application/product-review.service.js';
import { SellerCatalogService } from './application/seller-catalog.service.js';
import { ProductPublishWorker } from './application/product-publish.worker.js';
import { TaxonomyService } from './application/taxonomy.service.js';
import { BannedWordRepository } from './domain/banned-word.repository.js';
import { CategoryRepository } from './domain/category.repository.js';
import { ModerationReasonRepository } from './domain/moderation-reason.repository.js';
import { ProductRepository } from './domain/product.repository.js';
import { StockRepository } from './domain/stock.repository.js';
import { TaxonomyRepository } from './domain/taxonomy.repository.js';
import { PrismaBannedWordRepository } from './infrastructure/prisma-banned-word.repository.js';
import { PrismaCategoryRepository } from './infrastructure/prisma-category.repository.js';
import { PrismaModerationReasonRepository } from './infrastructure/prisma-moderation-reason.repository.js';
import { PrismaProductRepository } from './infrastructure/prisma-product.repository.js';
import { PrismaStockRepository } from './infrastructure/prisma-stock.repository.js';
import { PrismaTaxonomyRepository } from './infrastructure/prisma-taxonomy.repository.js';
import { AdminAttributesController } from './presentation/admin-attributes.controller.js';
import { AdminCategoriesController } from './presentation/admin-categories.controller.js';
import { AdminModerationController } from './presentation/admin-moderation.controller.js';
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
    AdminModerationController,
    TaxonomyController,
  ],
  providers: [
    CatalogService,
    AdminCategoryService,
    AdminTaxonomyService,
    ProductModerationService,
    ProductReviewService,
    SellerCatalogService,
    ProductPublishWorker,
    TaxonomyService,
    PrismaBannedWordRepository,
    PrismaCategoryRepository,
    PrismaModerationReasonRepository,
    PrismaProductRepository,
    PrismaStockRepository,
    PrismaTaxonomyRepository,
    // Порт логистики (`PDP-06`): до этапа 6.2 — заглушка `ST-16`.
    { provide: DeliveryEstimator, useClass: StubDeliveryEstimator },
    { provide: BannedWordRepository, useExisting: PrismaBannedWordRepository },
    { provide: CategoryRepository, useExisting: PrismaCategoryRepository },
    { provide: ModerationReasonRepository, useExisting: PrismaModerationReasonRepository },
    { provide: ProductRepository, useExisting: PrismaProductRepository },
    { provide: StockRepository, useExisting: PrismaStockRepository },
    { provide: TaxonomyRepository, useExisting: PrismaTaxonomyRepository },
  ],
  exports: [
    CatalogService,
    ProductModerationService,
    ProductReviewService,
    TaxonomyService,
    // Репозитории нужны глобальному `CatalogPortsModule` (этап 3.2): порты Brand 360
    // и словарь характеристик для разбора поискового запроса (этап 5.1).
    CategoryRepository,
    ProductRepository,
    TaxonomyRepository,
  ],
})
export class CatalogModule {}

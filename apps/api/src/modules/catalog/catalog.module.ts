import { Module } from '@nestjs/common';
import { MediaModule } from '../media/index.js';
import { SearchModule } from '../search/index.js';
import { ShopsModule } from '../shops/index.js';
import { CatalogService } from './application/catalog.service.js';
import { SellerCatalogService } from './application/seller-catalog.service.js';
import { CategoryRepository } from './domain/category.repository.js';
import { ProductRepository } from './domain/product.repository.js';
import { StockRepository } from './domain/stock.repository.js';
import { PrismaCategoryRepository } from './infrastructure/prisma-category.repository.js';
import { PrismaProductRepository } from './infrastructure/prisma-product.repository.js';
import { PrismaStockRepository } from './infrastructure/prisma-stock.repository.js';
import { CatalogController } from './presentation/catalog.controller.js';
import { CategoriesController } from './presentation/categories.controller.js';
import { SellerCatalogController } from './presentation/seller-catalog.controller.js';

@Module({
  imports: [ShopsModule, MediaModule, SearchModule],
  controllers: [CatalogController, CategoriesController, SellerCatalogController],
  providers: [
    CatalogService,
    SellerCatalogService,
    PrismaCategoryRepository,
    PrismaProductRepository,
    PrismaStockRepository,
    { provide: CategoryRepository, useExisting: PrismaCategoryRepository },
    { provide: ProductRepository, useExisting: PrismaProductRepository },
    { provide: StockRepository, useExisting: PrismaStockRepository },
  ],
  exports: [CatalogService],
})
export class CatalogModule {}

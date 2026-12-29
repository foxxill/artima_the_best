import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/index.js';
import { IdentityModule } from '../identity/index.js';
import { ShopsModule } from '../shops/index.js';
import { EditorialLabelService } from './application/editorial-label.service.js';
import { EditorialMaintenanceWorker } from './application/editorial-maintenance.worker.js';
import { EditorialService } from './application/editorial.service.js';
import { SelectionService } from './application/selection.service.js';
import { SitemapService } from './application/sitemap.service.js';
import { StorefrontService } from './application/storefront.service.js';
import { CollectionRepository } from './domain/collection.repository.js';
import { SelectionRepository } from './domain/selection.repository.js';
import { StorefrontRepository } from './domain/storefront.repository.js';
import { PrismaCollectionRepository } from './infrastructure/prisma-collection.repository.js';
import { PrismaSelectionRepository } from './infrastructure/prisma-selection.repository.js';
import { PrismaStorefrontRepository } from './infrastructure/prisma-storefront.repository.js';
import { AdminCollectionsController } from './presentation/admin-collections.controller.js';
import { AdminSelectionsController } from './presentation/admin-selections.controller.js';
import { AdminStorefrontsController } from './presentation/admin-storefronts.controller.js';
import { CollectionsController } from './presentation/collections.controller.js';
import { HomeController } from './presentation/home.controller.js';
import { SitemapController } from './presentation/sitemap.controller.js';

@Module({
  imports: [CatalogModule, ShopsModule, IdentityModule],
  controllers: [
    CollectionsController,
    HomeController,
    SitemapController,
    AdminCollectionsController,
    AdminSelectionsController,
    AdminStorefrontsController,
  ],
  providers: [
    EditorialService,
    SelectionService,
    SitemapService,
    StorefrontService,
    EditorialLabelService,
    EditorialMaintenanceWorker,
    PrismaCollectionRepository,
    PrismaSelectionRepository,
    PrismaStorefrontRepository,
    { provide: CollectionRepository, useExisting: PrismaCollectionRepository },
    { provide: SelectionRepository, useExisting: PrismaSelectionRepository },
    { provide: StorefrontRepository, useExisting: PrismaStorefrontRepository },
  ],
  exports: [
    EditorialService,
    SelectionService,
    StorefrontService,
    CollectionRepository,
    SelectionRepository,
    StorefrontRepository,
  ],
})
export class EditorialModule {}
import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { MediaModule } from '../media/index.js';
import { BrandApplicationService } from './application/brand-application.service.js';
import { ShopModerationService } from './application/shop-moderation.service.js';
import { ShopsService } from './application/shops.service.js';
import { ApplicationRepository } from './domain/application.repository.js';
import { ShopRepository } from './domain/shop.repository.js';
import { PrismaApplicationRepository } from './infrastructure/prisma-application.repository.js';
import { PrismaShopRepository } from './infrastructure/prisma-shop.repository.js';
import { AdminShopsController } from './presentation/admin-shops.controller.js';
import { BrandApplicationController } from './presentation/brand-application.controller.js';
import { PublicApplicationsController } from './presentation/public-applications.controller.js';
import { ShopsController } from './presentation/shops.controller.js';

@Module({
  imports: [IdentityModule, MediaModule],
  controllers: [
    ShopsController,
    BrandApplicationController,
    PublicApplicationsController,
    AdminShopsController,
  ],
  providers: [
    ShopsService,
    BrandApplicationService,
    ShopModerationService,
    PrismaShopRepository,
    PrismaApplicationRepository,
    { provide: ShopRepository, useExisting: PrismaShopRepository },
    { provide: ApplicationRepository, useExisting: PrismaApplicationRepository },
  ],
  exports: [ShopsService],
})
export class ShopsModule {}

import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { MediaModule } from '../media/index.js';
import { ShopModerationService } from './application/shop-moderation.service.js';
import { ShopsService } from './application/shops.service.js';
import { ShopRepository } from './domain/shop.repository.js';
import { PrismaShopRepository } from './infrastructure/prisma-shop.repository.js';
import { AdminShopsController } from './presentation/admin-shops.controller.js';
import { ShopsController } from './presentation/shops.controller.js';

@Module({
  imports: [IdentityModule, MediaModule],
  controllers: [ShopsController, AdminShopsController],
  providers: [
    ShopsService,
    ShopModerationService,
    PrismaShopRepository,
    { provide: ShopRepository, useExisting: PrismaShopRepository },
  ],
  exports: [ShopsService],
})
export class ShopsModule {}

import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/index.js';
import { ShopsService } from './application/shops.service.js';
import { ShopRepository } from './domain/shop.repository.js';
import { PrismaShopRepository } from './infrastructure/prisma-shop.repository.js';
import { ShopsController } from './presentation/shops.controller.js';

@Module({
  imports: [IdentityModule],
  controllers: [ShopsController],
  providers: [
    ShopsService,
    PrismaShopRepository,
    { provide: ShopRepository, useExisting: PrismaShopRepository },
  ],
  exports: [ShopsService],
})
export class ShopsModule {}

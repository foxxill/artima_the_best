import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/index.js';
import { SearchModule } from '../search/index.js';
import { ShopsModule } from '../shops/index.js';
import { CartService } from './application/cart.service.js';
import { CartRepository } from './domain/cart.repository.js';
import { PrismaCartRepository } from './infrastructure/prisma-cart.repository.js';
import { CartController } from './presentation/cart.controller.js';

@Module({
  imports: [CatalogModule, SearchModule, ShopsModule],
  controllers: [CartController],
  providers: [
    CartService,
    PrismaCartRepository,
    { provide: CartRepository, useExisting: PrismaCartRepository },
  ],
  exports: [CartService],
})
export class CartModule {}
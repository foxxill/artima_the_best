import { Module } from '@nestjs/common';
import { CartModule } from '../cart/index.js';
import { CatalogModule } from '../catalog/index.js';
import { PlatformModule } from '../platform/index.js';
import { SearchModule } from '../search/index.js';
import { ShopsModule } from '../shops/index.js';
import { CheckoutService } from './application/checkout.service.js';
import { OrderExpiryWorker } from './application/order-expiry.worker.js';
import { OrderMaintenanceWorker } from './application/order-maintenance.worker.js';
import { OrderService } from './application/order.service.js';
import { OrderRepository } from './domain/order.repository.js';
import { PrismaOrderRepository } from './infrastructure/prisma-order.repository.js';
import { CheckoutController } from './presentation/checkout.controller.js';
import { OrdersController } from './presentation/orders.controller.js';
import { SellerOrdersController } from './presentation/seller-orders.controller.js';

/**
 * `PaymentProvider` приходит из глобального `PaymentsModule` (AppModule):
 * `orders` не импортирует инфраструктуру платежей.
 */
@Module({
  imports: [CartModule, CatalogModule, PlatformModule, SearchModule, ShopsModule],
  controllers: [CheckoutController, OrdersController, SellerOrdersController],
  providers: [
    CheckoutService,
    OrderService,
    OrderExpiryWorker,
    OrderMaintenanceWorker,
    PrismaOrderRepository,
    { provide: OrderRepository, useExisting: PrismaOrderRepository },
  ],
  exports: [CheckoutService, OrderService, OrderRepository],
})
export class OrdersModule {}
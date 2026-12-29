import { Module } from '@nestjs/common';
import { CartModule } from '../cart/index.js';
import { CatalogModule } from '../catalog/index.js';
import { LogisticsModule } from '../logistics/index.js';
import { PlatformModule } from '../platform/index.js';
import { SearchModule } from '../search/index.js';
import { ShopsModule } from '../shops/index.js';
import { AdminOrderService } from './application/admin-order.service.js';
import { CheckoutSessionService } from './application/checkout-session.service.js';
import { CheckoutService } from './application/checkout.service.js';
import { GuestOrderService } from './application/guest-order.service.js';
import { OrderExpiryWorker } from './application/order-expiry.worker.js';
import { OrderMaintenanceWorker } from './application/order-maintenance.worker.js';
import { OrderService } from './application/order.service.js';
import { ReservationSweeper } from './application/reservation-sweeper.worker.js';
import { CheckoutSessionRepository } from './domain/checkout-session.repository.js';
import { OrderRepository } from './domain/order.repository.js';
import { PrismaCheckoutSessionRepository } from './infrastructure/prisma-checkout-session.repository.js';
import { PrismaOrderRepository } from './infrastructure/prisma-order.repository.js';
import { AdminOrdersController } from './presentation/admin-orders.controller.js';
import { CheckoutSessionController } from './presentation/checkout-session.controller.js';
import { CheckoutController } from './presentation/checkout.controller.js';
import { GuestOrdersController } from './presentation/guest-orders.controller.js';
import { OrdersController } from './presentation/orders.controller.js';
import { SellerOrdersController } from './presentation/seller-orders.controller.js';
import { TrackController } from './presentation/track.controller.js';

/**
 * `PaymentProvider` приходит из глобального `PaymentsModule` (AppModule):
 * `orders` не импортирует инфраструктуру платежей.
 */
@Module({
  imports: [CartModule, CatalogModule, LogisticsModule, PlatformModule, SearchModule, ShopsModule],
  controllers: [
    CheckoutController,
    CheckoutSessionController,
    GuestOrdersController,
    OrdersController,
    SellerOrdersController,
    AdminOrdersController,
    TrackController,
  ],
  providers: [
    AdminOrderService,
    CheckoutSessionService,
    CheckoutService,
    GuestOrderService,
    OrderService,
    OrderExpiryWorker,
    OrderMaintenanceWorker,
    ReservationSweeper,
    PrismaCheckoutSessionRepository,
    { provide: CheckoutSessionRepository, useExisting: PrismaCheckoutSessionRepository },
    PrismaOrderRepository,
    { provide: OrderRepository, useExisting: PrismaOrderRepository },
  ],
  exports: [
    AdminOrderService,
    CheckoutSessionService,
    CheckoutService,
    GuestOrderService,
    OrderService,
    OrderRepository,
  ],
})
export class OrdersModule {}
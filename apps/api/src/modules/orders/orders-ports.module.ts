import { Global, Module } from '@nestjs/common';
import { BrandOrdersPort } from '../../shared/kernel/orders/brand-orders.port.js';
import { GuestOrdersPort } from '../../shared/kernel/orders/guest-orders.port.js';
import { ProductOrdersPort } from '../../shared/kernel/orders/product-orders.port.js';
import { BrandOrdersService } from './application/brand-orders.service.js';
import { GuestOrderService } from './application/guest-order.service.js';
import { ProductOrdersService } from './application/product-orders.service.js';
import { OrdersModule } from './orders.module.js';

/**
 * Глобальный модуль-композиция портов заказов: `catalog` инжектит `ProductOrdersPort`
 * (этап 2.5), `shops` — `BrandOrdersPort` (этап 3.2), `identity` — `GuestOrdersPort`
 * (этап 6.5), не импортируя `orders` — иначе получился бы цикл
 * `orders → catalog`/`orders → shops`/`orders → identity`. Подключается в `AppModule`.
 */
@Global()
@Module({
  imports: [OrdersModule],
  providers: [
    ProductOrdersService,
    BrandOrdersService,
    { provide: ProductOrdersPort, useExisting: ProductOrdersService },
    { provide: BrandOrdersPort, useExisting: BrandOrdersService },
    { provide: GuestOrdersPort, useExisting: GuestOrderService },
  ],
  exports: [ProductOrdersPort, BrandOrdersPort, GuestOrdersPort],
})
export class OrdersPortsModule {}

import { Global, Module } from '@nestjs/common';
import { BrandOrdersPort } from '../../shared/kernel/orders/brand-orders.port.js';
import { ProductOrdersPort } from '../../shared/kernel/orders/product-orders.port.js';
import { BrandOrdersService } from './application/brand-orders.service.js';
import { ProductOrdersService } from './application/product-orders.service.js';
import { OrdersModule } from './orders.module.js';

/**
 * Глобальный модуль-композиция портов заказов: `catalog` инжектит `ProductOrdersPort`
 * (этап 2.5), `shops` — `BrandOrdersPort` (этап 3.2), не импортируя `orders` — иначе
 * получился бы цикл `orders → catalog`/`orders → shops`. Подключается в `AppModule`.
 */
@Global()
@Module({
  imports: [OrdersModule],
  providers: [
    ProductOrdersService,
    BrandOrdersService,
    { provide: ProductOrdersPort, useExisting: ProductOrdersService },
    { provide: BrandOrdersPort, useExisting: BrandOrdersService },
  ],
  exports: [ProductOrdersPort, BrandOrdersPort],
})
export class OrdersPortsModule {}

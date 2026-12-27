import { Global, Module } from '@nestjs/common';
import { ProductOrdersPort } from '../../shared/kernel/orders/product-orders.port.js';
import { ProductOrdersService } from './application/product-orders.service.js';
import { OrdersModule } from './orders.module.js';

/**
 * Глобальный модуль-композиция порта заказов (этап 2.5): `catalog` инжектит
 * `ProductOrdersPort`, не импортируя `orders` — иначе получился бы цикл
 * `orders → catalog`. Подключается в `AppModule` рядом с `PaymentsModule`.
 */
@Global()
@Module({
  imports: [OrdersModule],
  providers: [
    ProductOrdersService,
    { provide: ProductOrdersPort, useExisting: ProductOrdersService },
  ],
  exports: [ProductOrdersPort],
})
export class OrdersPortsModule {}

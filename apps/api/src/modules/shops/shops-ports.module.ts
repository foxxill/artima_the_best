import { Global, Module } from '@nestjs/common';
import { ShopAccessResolver } from '../../shared/kernel/shops/shop-access.port.js';
import { ShopAccessService } from './application/shop-access.service.js';
import { ShopsModule } from './shops.module.js';

/**
 * Глобальный модуль-композиция порта доступа к бренду (этап 3.4): `ShopPermissionGuard`
 * в `catalog`, `orders` и `reviews` инжектит `ShopAccessResolver`, не импортируя `shops`
 * — иначе получился бы цикл `shops → catalog → shops`. Подключается в `AppModule`.
 */
@Global()
@Module({
  imports: [ShopsModule],
  providers: [{ provide: ShopAccessResolver, useExisting: ShopAccessService }],
  exports: [ShopAccessResolver],
})
export class ShopsPortsModule {}

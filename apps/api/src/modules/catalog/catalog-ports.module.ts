import { Global, Module } from '@nestjs/common';
import { BrandCatalogPort } from '../../shared/kernel/catalog/brand-catalog.port.js';
import { CategoryLookupPort } from '../../shared/kernel/catalog/category-lookup.port.js';
import { BrandCatalogService } from './application/brand-catalog.service.js';
import { CategoryLookupService } from './application/category-lookup.service.js';
import { CatalogModule } from './catalog.module.js';

/**
 * Глобальный модуль-композиция портов каталога (этап 3.2): `shops` инжектит
 * `BrandCatalogPort` и `CategoryLookupPort`, не импортируя `catalog` — иначе получился
 * бы цикл `catalog → shops`. Подключается в `AppModule` рядом с `OrdersPortsModule`.
 */
@Global()
@Module({
  imports: [CatalogModule],
  providers: [
    BrandCatalogService,
    CategoryLookupService,
    { provide: BrandCatalogPort, useExisting: BrandCatalogService },
    { provide: CategoryLookupPort, useExisting: CategoryLookupService },
  ],
  exports: [BrandCatalogPort, CategoryLookupPort],
})
export class CatalogPortsModule {}

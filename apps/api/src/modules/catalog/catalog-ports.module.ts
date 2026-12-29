import { Global, Module } from '@nestjs/common';
import { BrandCatalogPort } from '../../shared/kernel/catalog/brand-catalog.port.js';
import { CategoryLookupPort } from '../../shared/kernel/catalog/category-lookup.port.js';
import { SearchTaxonomyPort } from '../../shared/kernel/catalog/search-taxonomy.port.js';
import { BrandCatalogService } from './application/brand-catalog.service.js';
import { CategoryLookupService } from './application/category-lookup.service.js';
import { SearchTaxonomyService } from './application/search-taxonomy.service.js';
import { CatalogModule } from './catalog.module.js';

/**
 * Глобальный модуль-композиция портов каталога (этап 3.2): `shops` инжектит
 * `BrandCatalogPort` и `CategoryLookupPort`, не импортируя `catalog` — иначе получился
 * бы цикл `catalog → shops`. `search` так же получает словарь характеристик через
 * `SearchTaxonomyPort` (этап 5.1). Подключается в `AppModule` рядом с `OrdersPortsModule`.
 */
@Global()
@Module({
  imports: [CatalogModule],
  providers: [
    BrandCatalogService,
    CategoryLookupService,
    SearchTaxonomyService,
    { provide: BrandCatalogPort, useExisting: BrandCatalogService },
    { provide: CategoryLookupPort, useExisting: CategoryLookupService },
    { provide: SearchTaxonomyPort, useExisting: SearchTaxonomyService },
  ],
  exports: [BrandCatalogPort, CategoryLookupPort, SearchTaxonomyPort],
})
export class CatalogPortsModule {}

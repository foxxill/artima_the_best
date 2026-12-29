import { Global, Module } from '@nestjs/common';
import { CollectionSearchPort } from '../../shared/kernel/editorial/collection-search.port.js';
import { EditorialLabelPort } from '../../shared/kernel/editorial/editorial-label.port.js';
import { CollectionSearchService } from './application/collection-search.service.js';
import { EditorialLabelService } from './application/editorial-label.service.js';
import { EditorialModule } from './editorial.module.js';

/**
 * Глобальный модуль-композиция портов редакции (этап 4.5): `catalog` инжектит
 * `EditorialLabelPort`, не импортируя `editorial` — иначе получился бы цикл
 * `editorial → catalog`. `search` так же получает подборки через `CollectionSearchPort`
 * (этап 5.1). Подключается в `AppModule` рядом с `CatalogPortsModule`.
 */
@Global()
@Module({
  imports: [EditorialModule],
  providers: [
    EditorialLabelService,
    CollectionSearchService,
    { provide: EditorialLabelPort, useExisting: EditorialLabelService },
    { provide: CollectionSearchPort, useExisting: CollectionSearchService },
  ],
  exports: [EditorialLabelPort, CollectionSearchPort],
})
export class EditorialPortsModule {}

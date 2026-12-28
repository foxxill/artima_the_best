import { Global, Module } from '@nestjs/common';
import { EditorialLabelPort } from '../../shared/kernel/editorial/editorial-label.port.js';
import { EditorialLabelService } from './application/editorial-label.service.js';
import { EditorialModule } from './editorial.module.js';

/**
 * Глобальный модуль-композиция порта меток редакции (этап 4.5): `catalog` инжектит
 * `EditorialLabelPort`, не импортируя `editorial` — иначе получился бы цикл
 * `editorial → catalog`. Подключается в `AppModule` рядом с `CatalogPortsModule`.
 */
@Global()
@Module({
  imports: [EditorialModule],
  providers: [
    EditorialLabelService,
    { provide: EditorialLabelPort, useExisting: EditorialLabelService },
  ],
  exports: [EditorialLabelPort],
})
export class EditorialPortsModule {}

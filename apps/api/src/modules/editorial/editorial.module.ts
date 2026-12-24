import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/index.js';
import { EditorialService } from './application/editorial.service.js';
import { CollectionRepository } from './domain/collection.repository.js';
import { PrismaCollectionRepository } from './infrastructure/prisma-collection.repository.js';
import { AdminCollectionsController } from './presentation/admin-collections.controller.js';
import { CollectionsController } from './presentation/collections.controller.js';

@Module({
  imports: [CatalogModule],
  controllers: [CollectionsController, AdminCollectionsController],
  providers: [
    EditorialService,
    PrismaCollectionRepository,
    { provide: CollectionRepository, useExisting: PrismaCollectionRepository },
  ],
  exports: [EditorialService],
})
export class EditorialModule {}
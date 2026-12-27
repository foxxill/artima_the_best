import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/index.js';
import { ShopsModule } from '../shops/index.js';
import { CommunityService } from './application/community.service.js';
import { UserCollectionService } from './application/user-collection.service.js';
import { CommunityRepository } from './domain/community.repository.js';
import { UserCollectionRepository } from './domain/user-collection.repository.js';
import { PrismaCommunityRepository } from './infrastructure/prisma-community.repository.js';
import { PrismaUserCollectionRepository } from './infrastructure/prisma-user-collection.repository.js';
import { MeCollectionsController } from './presentation/me-collections.controller.js';
import { MeCommunityController } from './presentation/me-community.controller.js';

@Module({
  imports: [CatalogModule, ShopsModule],
  controllers: [MeCommunityController, MeCollectionsController],
  providers: [
    CommunityService,
    UserCollectionService,
    PrismaCommunityRepository,
    { provide: CommunityRepository, useExisting: PrismaCommunityRepository },
    PrismaUserCollectionRepository,
    { provide: UserCollectionRepository, useExisting: PrismaUserCollectionRepository },
  ],
  exports: [CommunityService, UserCollectionService],
})
export class CommunityModule {}


import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/index.js';
import { ShopsModule } from '../shops/index.js';
import { CommunityService } from './application/community.service.js';
import { CommunityRepository } from './domain/community.repository.js';
import { PrismaCommunityRepository } from './infrastructure/prisma-community.repository.js';
import { MeCommunityController } from './presentation/me-community.controller.js';

@Module({
  imports: [CatalogModule, ShopsModule],
  controllers: [MeCommunityController],
  providers: [
    CommunityService,
    PrismaCommunityRepository,
    { provide: CommunityRepository, useExisting: PrismaCommunityRepository },
  ],
  exports: [CommunityService],
})
export class CommunityModule {}

import { Module } from '@nestjs/common';
import { PlatformModule } from '../platform/index.js';
import { ShopsModule } from '../shops/index.js';
import { EmbeddingQueue } from './application/embedding-queue.js';
import { EmbeddingWorker } from './application/embedding.worker.js';
import { RecommendationService } from './application/recommendation.service.js';
import { SearchMaintenanceWorker } from './application/search-maintenance.worker.js';
import { SearchProjection } from './application/search-projection.js';
import { SearchService } from './application/search.service.js';
import { EmbeddingProvider } from './domain/ports/embedding-provider.port.js';
import { SearchRepository } from './domain/search.repository.js';
import { AiTunnelEmbeddingProvider } from './infrastructure/ai-tunnel-embedding.provider.js';
import { PrismaSearchRepository } from './infrastructure/prisma-search.repository.js';
import { SearchSchemaGuard } from './infrastructure/search-schema.guard.js';
import { RecommendationsController } from './presentation/recommendations.controller.js';
import { SearchController } from './presentation/search.controller.js';

/**
 * `search` self-contained: документ, проекция, категории и сигналы живут в `search.*`.
 * `catalog`/`cart`/`orders` — владельцы данных — вызывают публичные `SearchProjection`,
 * `RecommendationService` и `EmbeddingQueue`; runtime-SQL чужие схемы не читает.
 * `shops` и `platform` подключены через публичные API.
 */
@Module({
  imports: [PlatformModule, ShopsModule],
  controllers: [SearchController, RecommendationsController],
  providers: [
    PrismaSearchRepository,
    AiTunnelEmbeddingProvider,
    SearchSchemaGuard,
    EmbeddingWorker,
    SearchMaintenanceWorker,
    EmbeddingQueue,
    SearchProjection,
    SearchService,
    RecommendationService,
    { provide: SearchRepository, useExisting: PrismaSearchRepository },
    { provide: EmbeddingProvider, useExisting: AiTunnelEmbeddingProvider },
  ],
  exports: [
    EmbeddingQueue,
    SearchProjection,
    EmbeddingWorker,
    SearchService,
    RecommendationService,
    SearchRepository,
    EmbeddingProvider,
  ],
})
export class SearchModule {}

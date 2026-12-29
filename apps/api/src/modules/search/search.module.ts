import { Module } from '@nestjs/common';
import { MediaModule } from '../media/index.js';
import { PlatformModule } from '../platform/index.js';
import { ShopsModule } from '../shops/index.js';
import { AiHistoryService } from './application/ai-history.service.js';
import { EmbeddingQueue } from './application/embedding-queue.js';
import { EmbeddingWorker } from './application/embedding.worker.js';
import { RecommendationService } from './application/recommendation.service.js';
import { SearchMaintenanceWorker } from './application/search-maintenance.worker.js';
import { SearchProjection } from './application/search-projection.js';
import { SearchQualityService } from './application/search-quality.service.js';
import { SearchService } from './application/search.service.js';
import { VisualSearchService } from './application/visual-search.service.js';
import { EmbeddingProvider } from './domain/ports/embedding-provider.port.js';
import { ImageAnalyzer } from './domain/ports/image-analyzer.port.js';
import { ImageModerationPort } from './domain/ports/image-moderation.port.js';
import { SearchRepository } from './domain/search.repository.js';
import { AiTunnelEmbeddingProvider } from './infrastructure/ai-tunnel-embedding.provider.js';
import { FakeImageModeration } from './infrastructure/fake-image-moderation.js';
import { PrismaSearchRepository } from './infrastructure/prisma-search.repository.js';
import { SearchSchemaGuard } from './infrastructure/search-schema.guard.js';
import { SharpImageAnalyzer } from './infrastructure/sharp-image-analyzer.js';
import { AdminSearchQualityController } from './presentation/admin-search-quality.controller.js';
import { MeAiHistoryController } from './presentation/me-ai-history.controller.js';
import { RecommendationsController } from './presentation/recommendations.controller.js';
import { SearchController } from './presentation/search.controller.js';

/**
 * `search` self-contained: документ, проекция, категории и сигналы живут в `search.*`,
 * разбор запросов и референсы визуального поиска — в `ai.*`.
 * `catalog`/`cart`/`orders` — владельцы данных — вызывают публичные `SearchProjection`,
 * `RecommendationService` и `EmbeddingQueue`; runtime-SQL чужие схемы не читает.
 * `shops`, `platform` и `media` (приватные файлы референсов, этап 5.2) подключены
 * через публичные API.
 */
@Module({
  imports: [PlatformModule, ShopsModule, MediaModule],
  controllers: [
    SearchController,
    RecommendationsController,
    AdminSearchQualityController,
    MeAiHistoryController,
  ],
  providers: [
    PrismaSearchRepository,
    AiTunnelEmbeddingProvider,
    SharpImageAnalyzer,
    FakeImageModeration,
    SearchSchemaGuard,
    EmbeddingWorker,
    SearchMaintenanceWorker,
    EmbeddingQueue,
    SearchProjection,
    SearchService,
    SearchQualityService,
    AiHistoryService,
    VisualSearchService,
    RecommendationService,
    { provide: SearchRepository, useExisting: PrismaSearchRepository },
    { provide: EmbeddingProvider, useExisting: AiTunnelEmbeddingProvider },
    { provide: ImageAnalyzer, useExisting: SharpImageAnalyzer },
    { provide: ImageModerationPort, useExisting: FakeImageModeration },
  ],
  exports: [
    EmbeddingQueue,
    SearchProjection,
    EmbeddingWorker,
    SearchService,
    SearchQualityService,
    VisualSearchService,
    RecommendationService,
    SearchRepository,
    EmbeddingProvider,
  ],
})
export class SearchModule {}

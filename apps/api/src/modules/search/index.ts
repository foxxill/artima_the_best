export { SearchModule } from './search.module.js';
export { EmbeddingQueue } from './application/embedding-queue.js';
export { EmbeddingWorker } from './application/embedding.worker.js';
export { RecommendationService } from './application/recommendation.service.js';
export { SearchProjection } from './application/search-projection.js';
export { SearchService } from './application/search.service.js';
export { EmbeddingProvider } from './domain/ports/embedding-provider.port.js';
export type { EmbedOptions } from './domain/ports/embedding-provider.port.js';
export { SearchRepository } from './domain/search.repository.js';
export type {
  ClaimedEmbeddingJob,
  SaveEmbeddingInput,
} from './domain/search.repository.js';
export type {
  InteractionKind,
  PopularRecommendationsInput,
  RecommendationResult,
  RecordInteractionsInput,
  TasteRecommendationsInput,
} from './domain/recommendation.entity.js';
export type {
  SearchFilters,
  SearchItem,
  SearchResult,
  SearchRow,
  SimilarResult,
} from './domain/search-result.entity.js';
export type {
  DocumentSource,
  DocumentVariant,
  EmbeddingSource,
} from './domain/document-source.js';
export type { EmbeddingJobStatus } from './domain/embedding-job.entity.js';

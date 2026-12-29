export { SearchModule } from './search.module.js';
/** Оставлен для backfill-скриптов и тестов; каталог ставит задачи через `SearchProjection.apply`. */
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
  SearchAttributeFilter,
  SearchBrandSectionItem,
  SearchCollectionSectionItem,
  SearchFilters,
  SearchItem,
  SearchMaterialSectionItem,
  SearchMeta,
  SearchResult,
  SearchRow,
  SearchSections,
  SearchSuggestResult,
  SearchSynonymRecord,
  SimilarResult,
} from './domain/search-result.entity.js';
export type {
  ChipKind,
  ChipValue,
  ExtractedQuery,
  SearchChip,
} from './domain/attribute-extraction.js';
export type { SearchIntent } from './domain/search-intent.js';
export type {
  DocumentSource,
  DocumentVariant,
  EmbeddingSource,
} from './domain/document-source.js';
export type {
  ApplyProductSearchOptions,
  CategorySearchSnapshot,
  ProductSearchProjectionInput,
  ProductSearchSnapshot,
} from './domain/product-search-snapshot.js';
export type { EmbeddingJobStatus } from './domain/embedding-job.entity.js';

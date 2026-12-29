export { SearchModule } from './search.module.js';
/** Оставлен для backfill-скриптов и тестов; каталог ставит задачи через `SearchProjection.apply`. */
export { EmbeddingQueue } from './application/embedding-queue.js';
export { EmbeddingWorker } from './application/embedding.worker.js';
export { RecommendationService } from './application/recommendation.service.js';
export { SearchProjection } from './application/search-projection.js';
export { SearchQualityService } from './application/search-quality.service.js';
export type { SearchQualityView } from './application/search-quality.service.js';
export { SearchService } from './application/search.service.js';
export type { SearchOptions } from './application/search.service.js';
export { AiHistoryService } from './application/ai-history.service.js';
export { VisualSearchService } from './application/visual-search.service.js';
export { EmbeddingProvider } from './domain/ports/embedding-provider.port.js';
export type { EmbedOptions } from './domain/ports/embedding-provider.port.js';
export { ImageAnalyzer } from './domain/ports/image-analyzer.port.js';
export type { ImageAnalyzerInput } from './domain/ports/image-analyzer.port.js';
export { ImageModerationPort } from './domain/ports/image-moderation.port.js';
export type {
  ImageModerationInput,
  ImageModerationReason,
  ImageModerationVerdict,
} from './domain/ports/image-moderation.port.js';
export { SearchRepository } from './domain/search.repository.js';
export type {
  ClaimedEmbeddingJob,
  SaveEmbeddingInput,
} from './domain/search.repository.js';
export type {
  ImageAnalysis,
  ImageDescription,
  ImageFeature,
} from './domain/image-features.js';
export type {
  ExpiredImageReference,
  ImageCrop,
  ImageReferenceOwner,
  ImageReferenceRecord,
  ImageReferenceStatus,
  SaveImageReferenceInput,
  VisualSearchResult,
} from './domain/image-reference.entity.js';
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
export {
  applyFairExposure,
  FAIR_EXPOSURE_BRAND_LIMIT,
  FAIR_EXPOSURE_CONSECUTIVE_LIMIT,
  FAIR_EXPOSURE_TOP_WINDOW,
  NEW_BRAND_QUOTA_RATIO,
} from './domain/fair-exposure.js';
export type { FairExposureOptions } from './domain/fair-exposure.js';
export { averageNdcg, ndcgAtK, NDCG_K } from './domain/ndcg.js';
export type {
  SearchQualityBrandShare,
  SearchQualityMetrics,
  SearchQualityReasonShare,
  SearchQualityTopQuery,
} from './domain/search-quality.js';
export type {
  AdminSynonymRecord,
  AiHistoryImageRecord,
  AiHistoryItem,
  AiHistoryQueryRecord,
  AiHistoryView,
  GoldenQueryInput,
  GoldenQueryRecord,
  SaveSearchFeedbackInput,
  SearchFeedbackVerdict,
  SearchQualityRawMetrics,
  SearchQualitySnapshotInput,
  SearchQualitySnapshotRecord,
  SynonymInput,
} from './domain/search-quality.entity.js';

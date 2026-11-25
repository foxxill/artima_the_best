export { SearchModule } from './search.module.js';
export { EmbeddingQueue } from './application/embedding-queue.js';
export { EmbeddingWorker } from './application/embedding.worker.js';
export { SearchProjection } from './application/search-projection.js';
export { EmbeddingProvider } from './domain/ports/embedding-provider.port.js';
export { SearchRepository } from './domain/search.repository.js';
export type {
  ClaimedEmbeddingJob,
  SaveEmbeddingInput,
} from './domain/search.repository.js';
export type {
  DocumentSource,
  DocumentVariant,
  EmbeddingSource,
} from './domain/document-source.js';
export type { EmbeddingJobStatus } from './domain/embedding-job.entity.js';

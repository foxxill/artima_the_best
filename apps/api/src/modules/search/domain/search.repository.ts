import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { EmbeddingSource } from './document-source.js';

export interface ClaimedEmbeddingJob {
  readonly id: string;
  readonly productId: string;
  readonly attempts: number;
}

export interface SaveEmbeddingInput {
  readonly source: EmbeddingSource;
  readonly document: string;
  readonly sourceHash: string;
  readonly model: string;
  readonly vector: readonly number[];
}

/**
 * Хранилище `search`: задачи, документ и вектор. Единственный модуль, который
 * читает чужие таблицы напрямую (`catalog.*`) — осознанное отступление MVP §4,
 * помечено в инфраструктуре комментарием `MVP: cross-module read`.
 */
export abstract class SearchRepository {
  /** Задача встаёт в очередь идемпотентно: `dedupeKey` один на товар. */
  abstract enqueue(productId: string, tx?: DbTransaction): Promise<void>;

  /** `UPDATE … FOR UPDATE SKIP LOCKED … RETURNING`: безопасно при нескольких воркерах. */
  abstract claimJobs(limit: number): Promise<ClaimedEmbeddingJob[]>;

  abstract loadSource(productId: string): Promise<EmbeddingSource | null>;

  /** `sourceHash` сохранённого документа: совпал — модель не вызывается. */
  abstract findDocSourceHash(productId: string): Promise<string | null>;

  /** Документ и вектор пишутся одной транзакцией: проекция не расходится с вектором. */
  abstract saveDocAndEmbedding(input: SaveEmbeddingInput): Promise<void>;

  abstract markDone(jobId: string): Promise<void>;
  abstract scheduleRetry(jobId: string, runAfter: Date, error: string): Promise<void>;
  abstract markFailed(jobId: string, error: string): Promise<void>;

  /**
   * Обновляет цену/наличие/видимость в проекции без вызова модели (§7.3.1).
   * `tx` — чтобы попасть в ту же транзакцию, что и правка каталога.
   */
  abstract refreshProjection(productId: string, tx?: DbTransaction): Promise<void>;

  /** Сверяет `vector(N)` в БД с конфигом: расхождение — отказ старта, а не битые векторы. */
  abstract assertEmbeddingDimensions(expected: number): Promise<void>;
}

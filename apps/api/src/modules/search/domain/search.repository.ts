import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { EmbeddingSource } from './document-source.js';
import type {
  PopularRecommendationsInput,
  RecordInteractionsInput,
  TasteRecommendationsInput,
} from './recommendation.entity.js';
import type {
  SearchRow,
  SimilarSearchInput,
  TextSearchInput,
  VectorSearchInput,
} from './search-result.entity.js';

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

  /** Модель сохранённого вектора товара: «похожие» не зависят от текущего AI-конфига. */
  abstract findEmbeddingModel(productId: string): Promise<string | null>;

  /** Возвращает `RUNNING`-задачи старше порога в `PENDING`, чтобы рестарт не терял пересчёт. */
  abstract recoverStaleRunning(olderThan: Date, limit: number): Promise<number>;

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

  /** Векторная выдача: точный перебор по косинусу (HNSW для `vector(1024)` возможен, но не включён до 5–10k). */
  abstract searchByVector(input: VectorSearchInput): Promise<SearchRow[]>;

  /** Деградация без AI: `plainto_tsquery('russian')` по индексу на выражении (MVP §7.5). */
  abstract searchByText(input: TextSearchInput): Promise<SearchRow[]>;

  /** «Похожие» по сохранённому вектору товара: модель не вызывается. */
  abstract findSimilar(input: SimilarSearchInput): Promise<SearchRow[]>;

  /** Путь категории по slug — для фильтра по поддереву (MVP: cross-module read). */
  abstract findCategoryPath(slug: string): Promise<string | null>;

  /** Существование товара: `similar` отвечает `404` только на неизвестный id. */
  abstract productExists(productId: string): Promise<boolean>;

  /** Запись сигналов интереса. Дубликаты допустимы: это история, а не счётчик. */
  abstract recordInteractions(input: RecordInteractionsInput): Promise<void>;

  /**
   * Вкусовая выдача (MVP §7.6): окно 50 товаров за 30 дней, вес `ORDER=3`/`CART=2`/`VIEW=1`,
   * среднее векторов, исключение купленного/корзинного/просмотренного.
   * Пустой результат — сигнал для перехода на популярное.
   */
  abstract findTasteRecommendations(input: TasteRecommendationsInput): Promise<SearchRow[]>;

  /**
   * Холодный старт и деградация (MVP §7.6/§7.7). Читает `catalog.Product` напрямую, а не
   * `ProductSearchDoc`: популярное обязано работать без AI и без посчитанных векторов.
   */
  abstract findPopularRecommendations(input: PopularRecommendationsInput): Promise<SearchRow[]>;
}

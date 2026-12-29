import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { EmbeddingSource } from './document-source.js';
import type {
  ExpiredImageReference,
  ImageReferenceRecord,
  SaveImageReferenceInput,
} from './image-reference.entity.js';
import type {
  ApplyProductSearchOptions,
  CategorySearchSnapshot,
  ProductSearchProjectionInput,
} from './product-search-snapshot.js';
import type {
  PopularRecommendationsInput,
  RecordInteractionsInput,
  TasteRecommendationsInput,
} from './recommendation.entity.js';
import type {
  SaveSearchQueryInput,
  SearchRow,
  SearchSynonymRecord,
  SimilarSearchInput,
  TextSearchInput,
  VectorSearchInput,
} from './search-result.entity.js';
import type {
  AdminSynonymRecord,
  AiHistoryImageRecord,
  AiHistoryQueryRecord,
  GoldenQueryInput,
  GoldenQueryRecord,
  SaveSearchFeedbackInput,
  SearchQualityRawMetrics,
  SearchQualitySnapshotInput,
  SearchQualitySnapshotRecord,
  SynonymInput,
} from './search-quality.entity.js';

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
 * Хранилище `search`: задачи, документ, вектор и проекции. Runtime-код не читает
 * `catalog.*`, `cart.*` и `orders.*`: всё нужное приходит снимком от владельца.
 */
export abstract class SearchRepository {
  /** Идемпотентно обновляет read-model товара и при необходимости ставит задачу. */
  abstract applyProjection(
    snapshot: ProductSearchProjectionInput,
    options: ApplyProductSearchOptions,
  ): Promise<void>;

  /** Проекция категорий для фильтра поиска; обновляется снимком из `catalog`. */
  abstract applyCategories(categories: readonly CategorySearchSnapshot[]): Promise<void>;

  /** Удалённые в `catalog` категории убираются из фильтра поиска по slug (этап 4 «Демо v2»). */
  abstract removeCategories(slugs: readonly string[]): Promise<void>;

  /** Удаление товара из поиска (товар удалён в `catalog`). */
  abstract removeProjection(productId: string): Promise<void>;

  /** Задача встаёт в очередь идемпотентно: `dedupeKey` один на товар. */
  abstract enqueue(productId: string, tx?: DbTransaction): Promise<void>;

  /** `UPDATE … FOR UPDATE SKIP LOCKED … RETURNING`: безопасно при нескольких воркерах. */
  abstract claimJobs(limit: number): Promise<ClaimedEmbeddingJob[]>;

  abstract loadSource(productId: string): Promise<EmbeddingSource | null>;

  /** `sourceHash` сохранённого вектора: совпал — модель не вызывается. */
  abstract findEmbeddingSourceHash(productId: string, model: string): Promise<string | null>;

  /** Модель сохранённого вектора товара: «похожие» не зависят от текущего AI-конфига. */
  abstract findEmbeddingModel(productId: string): Promise<string | null>;

  /** Возвращает `RUNNING`-задачи старше порога в `PENDING`, чтобы рестарт не терял пересчёт. */
  abstract recoverStaleRunning(olderThan: Date, limit: number): Promise<number>;

  /**
   * Документ и вектор пишутся одной транзакцией. `false` — снимок уже новее,
   * запись пропущена; новая задача уже стоит в очереди.
   */
  abstract saveDocAndEmbedding(input: SaveEmbeddingInput): Promise<boolean>;

  abstract markDone(jobId: string): Promise<void>;
  abstract scheduleRetry(jobId: string, runAfter: Date, error: string): Promise<void>;
  abstract markFailed(jobId: string, error: string): Promise<void>;

  /** Сверяет `vector(N)` в БД с конфигом: расхождение — отказ старта, а не битые векторы. */
  abstract assertEmbeddingDimensions(expected: number): Promise<void>;

  /** Векторная выдача: точный перебор по косинусу (HNSW для `vector(1024)` возможен, но не включён до 5–10k). */
  abstract searchByVector(input: VectorSearchInput): Promise<SearchRow[]>;

  /** Деградация без AI: `plainto_tsquery('russian')` по индексу на выражении (MVP §7.5). */
  abstract searchByText(input: TextSearchInput): Promise<SearchRow[]>;

  /** «Похожие» по сохранённому вектору товара: модель не вызывается. */
  abstract findSimilar(input: SimilarSearchInput): Promise<SearchRow[]>;

  /** Путь категории по slug — из проекции `SearchCategory`, без чтения `catalog`. */
  abstract findCategoryPath(slug: string): Promise<string | null>;

  /** Существование товара: `similar` отвечает `404` только на неизвестный id. */
  abstract productExists(productId: string): Promise<boolean>;

  /** Бренд товара: «похожие» освобождают первые 4 позиции от исходного бренда (этап 5.2). */
  abstract findProductShopId(productId: string): Promise<string | null>;

  /** Запись сигналов интереса. Дубликаты допустимы: это история, а не счётчик. */
  abstract recordInteractions(input: RecordInteractionsInput): Promise<void>;

  /** Текущий набор корзины: `inCart` истинно только для переданных товаров. */
  abstract replaceCartSignals(userId: string, productIds: readonly string[]): Promise<void>;

  /** Оплаченные товары исключаются из рекомендаций без чтения `orders.*`. */
  abstract markOrdered(userId: string, productIds: readonly string[]): Promise<void>;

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

  /** Maintenance: удаляет старые сигналы интереса. Только схема `search`. */
  abstract deleteInteractionsBefore(before: Date): Promise<number>;

  /** Maintenance: удаляет завершённые задачи эмбеддинга старше cutoff. */
  abstract deleteFinishedJobsBefore(before: Date): Promise<number>;

  /** Активный словарь синонимов и транслитерации (`ST-17`, этап 5.1). */
  abstract findSynonyms(): Promise<SearchSynonymRecord[]>;

  /**
   * Опечатки через `pg_trgm` (`AI-F08`, этап 5.1): для каждого термина — ближайший
   * канонический из словаря, если сходство не ниже порога.
   */
  abstract findTrigramSynonyms(
    terms: readonly string[],
    threshold: number,
  ): Promise<ReadonlyMap<string, string>>;

  /** Сохранённый разбор запроса (`ai.SearchQuery`, этап 5.1): TTL задаёт вызывающий. */
  abstract saveSearchQuery(input: SaveSearchQueryInput): Promise<string>;

  /**
   * Итог выдачи для метрик `ADM-33` (этап 5.3): сколько товаров показано и каких
   * брендов. Пишется после поиска, сбой не ломает выдачу.
   */
  abstract recordQueryResults(
    id: string,
    resultCount: number,
    shopIds: readonly string[],
  ): Promise<void>;

  /** История AI пользователя (`ACC-22`, этап 5.4): его запросы, свежие первыми. */
  abstract findUserSearchQueries(userId: string, limit: number): Promise<AiHistoryQueryRecord[]>;

  /** Удаление истории запросов пользователя (`DELETE /api/me/ai-history`). */
  abstract deleteUserSearchQueries(userId: string): Promise<number>;

  /** Удаление одного запроса истории: `false` — запроса нет или он чужой. */
  abstract deleteUserSearchQuery(id: string, userId: string): Promise<boolean>;

  /** Референсы пользователя для истории AI (`ACC-22`, этап 5.4). */
  abstract findUserImageReferences(userId: string): Promise<AiHistoryImageRecord[]>;

  /** Обратная связь по выдаче (`AI-F10`, этап 5.3): возвращает id записи. */
  abstract saveSearchFeedback(input: SaveSearchFeedbackInput): Promise<string>;

  /** Сырые счётчики периода для консоли качества (`ADM-33`, этап 5.3). */
  abstract findSearchQualityMetrics(from: Date, to: Date): Promise<SearchQualityRawMetrics>;

  /** Срез качества за период: повторный срез за тот же период перезаписывается. */
  abstract saveQualitySnapshot(input: SearchQualitySnapshotInput): Promise<SearchQualitySnapshotRecord>;

  /** Последний срез качества: с ним сравнивают текущие метрики. */
  abstract findLatestQualitySnapshot(): Promise<SearchQualitySnapshotRecord | null>;

  /** Golden set (`AI-A04`, этап 5.3): все записи или только активные. */
  abstract findGoldenQueries(activeOnly?: boolean): Promise<GoldenQueryRecord[]>;

  /** Разметка golden set: запросы добавляются и обновляются по `query`. */
  abstract upsertGoldenQueries(items: readonly GoldenQueryInput[]): Promise<GoldenQueryRecord[]>;

  /** Словарь синонимов глазами админки (`ST-17`, этап 5.3): включая неактивные. */
  abstract findAllSynonyms(): Promise<AdminSynonymRecord[]>;

  /** Правка словаря синонимов (`PUT /api/admin/search-quality/synonyms`). */
  abstract upsertSynonyms(items: readonly SynonymInput[]): Promise<AdminSynonymRecord[]>;

  /** Популярные запросы для подсказок (`AI-F02`): свежие и не истёкшие, по началу строки. */
  abstract findPopularQueries(prefix: string, limit: number): Promise<string[]>;

  /** Категории для подсказок (`AI-F02`): активные, по началу названия или slug. */
  abstract findSuggestCategories(
    prefix: string,
    limit: number,
  ): Promise<{ readonly slug: string; readonly name: string }[]>;

  /** Maintenance: удаляет истёкшие разборы запросов (`ai.SearchQuery`). */
  abstract deleteExpiredSearchQueries(before: Date): Promise<number>;

  /** Сохранение референса визуального поиска (`ai.ImageReference`, этап 5.2). */
  abstract saveImageReference(input: SaveImageReferenceInput): Promise<string>;

  /** Референс по id: владелец проверяется в сервисе, а не в SQL. */
  abstract findImageReference(id: string): Promise<ImageReferenceRecord | null>;

  /** Удаление референса вместе с вектором (этап 5.2). */
  abstract deleteImageReference(id: string): Promise<void>;

  /** Истёкшие референсы для maintenance-воркера (`D-15`): строка и её файл. */
  abstract findExpiredImageReferences(before: Date, limit: number): Promise<ExpiredImageReference[]>;
}

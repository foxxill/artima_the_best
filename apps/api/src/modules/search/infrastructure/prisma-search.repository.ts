import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { DocumentVariant, EmbeddingSource } from '../domain/document-source.js';
import type { ImageFeature } from '../domain/image-features.js';
import type {
  ExpiredImageReference,
  ImageReferenceRecord,
  ImageReferenceStatus,
  SaveImageReferenceInput,
} from '../domain/image-reference.entity.js';
import type {
  ApplyProductSearchOptions,
  CategorySearchSnapshot,
  ProductSearchProjectionInput,
} from '../domain/product-search-snapshot.js';
import type {
  PopularRecommendationsInput,
  RecordInteractionsInput,
  TasteRecommendationsInput,
} from '../domain/recommendation.entity.js';
import type {
  SaveSearchQueryInput,
  SearchAttributeFilter,
  SearchRow,
  SearchSynonymRecord,
  SimilarSearchInput,
  TextSearchInput,
  VectorSearchInput,
} from '../domain/search-result.entity.js';
import {
  SearchRepository,
  type ClaimedEmbeddingJob,
  type SaveEmbeddingInput,
} from '../domain/search.repository.js';

interface DimensionRow {
  readonly dims: number;
}

interface RawSearchRow {
  readonly productId: string;
  readonly shopId: string;
  readonly title: string;
  readonly slug: string;
  readonly priceFromMinor: number;
  readonly imageUrls: string[];
  readonly imageThumbUrls: string[];
  readonly publishedAt: Date | null;
  readonly score: number | null;
}

interface RawImageReferenceRow {
  readonly id: string;
  readonly userId: string | null;
  readonly guestSessionId: string | null;
  readonly mediaId: string;
  readonly model: string;
  readonly features: Prisma.JsonValue;
  readonly status: string;
  readonly expiresAt: Date;
  readonly embedding: string | null;
}

@Injectable()
export class PrismaSearchRepository extends SearchRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async enqueue(productId: string, tx?: DbTransaction): Promise<void> {
    // Повторная правка во время `RUNNING` возвращает задачу в `PENDING` (§7.1).
    // Время берётся из БД (`now()`): `runAfter` сравнивается с `now()` в claim,
    // и рассинхрон часов приложения и Postgres не должен откладывать задачу.
    const db = tx ? asTransaction(tx) : this.prisma;
    const dedupeKey = `text:${productId}`;
    await db.$executeRaw`
      INSERT INTO "search"."EmbeddingJob"
        ("id", "dedupeKey", "productId", "status", "attempts", "runAfter", "createdAt", "updatedAt")
      VALUES
        (gen_random_uuid()::text, ${dedupeKey}, ${productId}, 'PENDING', 0, now(), now(), now())
      ON CONFLICT ("dedupeKey") DO UPDATE
         SET "status" = 'PENDING',
             "runAfter" = now(),
             "attempts" = 0,
             "lastError" = NULL,
             "updatedAt" = now()
    `;
  }

  async claimJobs(limit: number): Promise<ClaimedEmbeddingJob[]> {
    return this.prisma.$queryRaw<ClaimedEmbeddingJob[]>`
      UPDATE "search"."EmbeddingJob"
         SET "status" = 'RUNNING'::"search"."EmbeddingJobStatus",
             "attempts" = "attempts" + 1,
             "updatedAt" = now()
       WHERE "id" IN (
         SELECT "id" FROM "search"."EmbeddingJob"
          WHERE "status" = 'PENDING'::"search"."EmbeddingJobStatus" AND "runAfter" <= now()
          ORDER BY "runAfter"
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
       )
      RETURNING "id", "productId", "attempts"
    `;
  }

  async applyProjection(
    input: ProductSearchProjectionInput,
    options: ApplyProductSearchOptions,
  ): Promise<void> {
    const data = {
      shopId: input.shopId,
      categoryPath: input.categoryPath,
      categoryTitle: input.categoryTitle,
      title: input.title,
      slug: input.slug,
      description: input.description,
      materials: [...input.materials],
      tags: [...input.tags],
      variants: input.variants as unknown as Prisma.InputJsonValue,
      attributes: input.attributes as unknown as Prisma.InputJsonValue,
      document: input.document,
      priceFromMinor: input.priceFromMinor,
      inStock: input.inStock,
      isPublished: input.isPublished,
      isHidden: input.isHidden,
      salesCount: input.salesCount,
      imageCardUrls: [...input.imageCardUrls],
      imageThumbUrls: [...input.imageThumbUrls],
      publishedAt: input.publishedAt,
      sourceHash: input.sourceHash,
    };

    const execute = async (tx: Prisma.TransactionClient): Promise<void> => {
      await tx.productSearchDoc.upsert({
        where: { productId: input.productId },
        create: {
          productId: input.productId,
          ...data,
          sourceVersion: 0,
        },
        update: {
          ...data,
          // Версия защищает от перезаписи документа, но цена/остаток документ не меняют:
          // иначе идущая задача вектора стала бы «устаревшей» без новой задачи.
          ...(options.requestEmbedding ? { sourceVersion: { increment: 1 } } : {}),
        },
      });
      if (options.requestEmbedding) {
        await this.enqueue(input.productId, tx as unknown as DbTransaction);
      }
    };

    if (options.tx) {
      await execute(asTransaction(options.tx));
      return;
    }
    await this.prisma.$transaction(execute);
  }

  async applyCategories(categories: readonly CategorySearchSnapshot[]): Promise<void> {
    if (categories.length === 0) {
      return;
    }
    await this.prisma.$transaction(
      categories.map((category) =>
        this.prisma.searchCategory.upsert({
          where: { slug: category.slug },
          create: {
            slug: category.slug,
            path: category.path,
            name: category.name,
            isActive: category.isActive,
            position: category.position,
          },
          update: {
            path: category.path,
            name: category.name,
            isActive: category.isActive,
            position: category.position,
          },
        }),
      ),
    );
  }

  async removeCategories(slugs: readonly string[]): Promise<void> {
    if (slugs.length === 0) {
      return;
    }
    await this.prisma.searchCategory.deleteMany({ where: { slug: { in: [...slugs] } } });
  }

  async removeProjection(productId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.productEmbedding.deleteMany({ where: { productId } }),
      this.prisma.embeddingJob.deleteMany({ where: { productId } }),
      this.prisma.productSearchDoc.deleteMany({ where: { productId } }),
    ]);
  }

  async loadSource(productId: string): Promise<EmbeddingSource | null> {
    const row = await this.prisma.productSearchDoc.findUnique({ where: { productId } });
    if (!row) {
      return null;
    }
    return {
      productId: row.productId,
      sourceVersion: row.sourceVersion,
      title: row.title,
      description: row.description,
      materials: row.materials,
      tags: row.tags,
      categoryPath: row.categoryPath,
      categoryTitle: row.categoryTitle,
      variants: toDocumentVariants(row.variants),
    };
  }

  async findEmbeddingSourceHash(productId: string, model: string): Promise<string | null> {
    const row = await this.prisma.productEmbedding.findFirst({
      where: { productId, model },
      select: { sourceHash: true },
    });
    return row?.sourceHash ?? null;
  }

  async findEmbeddingModel(productId: string): Promise<string | null> {
    const rows = await this.prisma.$queryRaw<{ model: string }[]>`
      SELECT "model" FROM "search"."ProductEmbedding"
       WHERE "productId" = ${productId}
       ORDER BY "updatedAt" DESC
       LIMIT 1
    `;
    return rows[0]?.model ?? null;
  }

  async recoverStaleRunning(olderThan: Date, limit: number): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE "search"."EmbeddingJob"
         SET "status" = 'PENDING'::"search"."EmbeddingJobStatus",
             "runAfter" = now(),
             "lastError" = 'recovered after stale RUNNING',
             "updatedAt" = now()
       WHERE "id" IN (
         SELECT "id" FROM "search"."EmbeddingJob"
          WHERE "status" = 'RUNNING'::"search"."EmbeddingJobStatus"
            AND "updatedAt" < ${olderThan}
          ORDER BY "updatedAt" ASC
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
       )
      RETURNING "id"
    `;
    return rows.length;
  }

  async saveDocAndEmbedding(input: SaveEmbeddingInput): Promise<boolean> {
    const { source } = input;

    return this.prisma.$transaction(async (tx) => {
      // Снимок мог обновиться, пока считалась модель: не перезаписываем более новый.
      const updated = await tx.productSearchDoc.updateMany({
        where: { productId: source.productId, sourceVersion: source.sourceVersion },
        data: { document: input.document, sourceHash: input.sourceHash },
      });
      if (updated.count === 0) {
        return false;
      }

      // Prisma не принимает `vector` в параметрах: литерал + приведение типа (§7.5).
      await tx.$executeRaw`
        INSERT INTO "search"."ProductEmbedding"
          ("productId", "model", "sourceHash", "embedding", "updatedAt")
        VALUES
          (${source.productId}, ${input.model}, ${input.sourceHash}, ${toVectorLiteral(input.vector)}::vector, now())
        ON CONFLICT ("productId", "model") DO UPDATE
           SET "sourceHash" = EXCLUDED."sourceHash",
               "embedding" = EXCLUDED."embedding",
               "updatedAt" = now()
      `;
      return true;
    });
  }

  async markDone(jobId: string): Promise<void> {
    await this.prisma.embeddingJob.update({
      where: { id: jobId },
      data: { status: 'DONE', lastError: null },
    });
  }

  async scheduleRetry(jobId: string, runAfter: Date, error: string): Promise<void> {
    await this.prisma.embeddingJob.update({
      where: { id: jobId },
      data: { status: 'PENDING', runAfter, lastError: truncateError(error) },
    });
  }

  async markFailed(jobId: string, error: string): Promise<void> {
    await this.prisma.embeddingJob.update({
      where: { id: jobId },
      data: { status: 'FAILED', lastError: truncateError(error) },
    });
  }

  async searchByVector(input: VectorSearchInput): Promise<SearchRow[]> {
    if (input.shopIds.length === 0) {
      return [];
    }

    // Все поля выдачи уже в `ProductSearchDoc`: JOIN с `catalog` не нужен.
    // Порог не применяется: в поиске важен порядок, а не отсечение (MVP §7.5).
    const vector = toVectorLiteral(input.vector);
    const categoryPath = input.categoryPath ?? null;
    const minPriceMinor = input.minPriceMinor ?? null;
    const maxPriceMinor = input.maxPriceMinor ?? null;

    const rows = await this.prisma.$queryRaw<RawSearchRow[]>`
      SELECT d."productId"      AS "productId",
             d."shopId"         AS "shopId",
             d."title"          AS "title",
             d."slug"           AS "slug",
             d."priceFromMinor" AS "priceFromMinor",
             d."imageCardUrls"  AS "imageUrls",
             d."imageThumbUrls" AS "imageThumbUrls",
             d."publishedAt"    AS "publishedAt",
             1 - (e."embedding" <=> ${vector}::vector) AS "score"
        FROM "search"."ProductSearchDoc" d
        JOIN "search"."ProductEmbedding" e
          ON e."productId" = d."productId" AND e."model" = ${input.model}
       WHERE d."isPublished"
         AND NOT d."isHidden"
         ${HIDDEN_CATEGORY_FILTER}
         AND d."shopId" IN (${Prisma.join(input.shopIds)})
         AND (${!input.inStock}::boolean OR d."inStock")
         AND (${categoryPath}::text IS NULL OR d."categoryPath" LIKE ${categoryPath}::text || '%')
         AND (${minPriceMinor}::int IS NULL OR d."priceFromMinor" >= ${minPriceMinor}::int)
         AND (${maxPriceMinor}::int IS NULL OR d."priceFromMinor" <= ${maxPriceMinor}::int)
         ${attributeFilterSql(input.attributes)}
       ORDER BY e."embedding" <=> ${vector}::vector ASC,
                d."publishedAt" DESC NULLS LAST,
                d."productId" ASC
       LIMIT ${input.limit}
    `;

    return rows.map(toSearchRow);
  }

  async searchByText(input: TextSearchInput): Promise<SearchRow[]> {
    if (input.shopIds.length === 0) {
      return [];
    }

    // Выражение обязано совпадать с индексом `ProductSearchDoc_document_fts_idx`:
    // `to_tsvector('russian', "document")` (MVP §7.5).
    const categoryPath = input.categoryPath ?? null;
    const minPriceMinor = input.minPriceMinor ?? null;
    const maxPriceMinor = input.maxPriceMinor ?? null;
    const model = input.withoutEmbeddingModel ?? null;

    const rows = await this.prisma.$queryRaw<RawSearchRow[]>`
      SELECT d."productId"      AS "productId",
             d."shopId"         AS "shopId",
             d."title"          AS "title",
             d."slug"           AS "slug",
             d."priceFromMinor" AS "priceFromMinor",
             d."imageCardUrls"  AS "imageUrls",
             d."imageThumbUrls" AS "imageThumbUrls",
             d."publishedAt"    AS "publishedAt",
             ts_rank_cd(to_tsvector('russian', d."document"), q) AS "score"
        FROM "search"."ProductSearchDoc" d
        CROSS JOIN plainto_tsquery('russian', ${input.query}) AS q
       WHERE d."isPublished"
         AND NOT d."isHidden"
         ${HIDDEN_CATEGORY_FILTER}
         AND d."shopId" IN (${Prisma.join(input.shopIds)})
         AND (${!input.inStock}::boolean OR d."inStock")
         AND (${categoryPath}::text IS NULL OR d."categoryPath" LIKE ${categoryPath}::text || '%')
         AND (${minPriceMinor}::int IS NULL OR d."priceFromMinor" >= ${minPriceMinor}::int)
         AND (${maxPriceMinor}::int IS NULL OR d."priceFromMinor" <= ${maxPriceMinor}::int)
         ${attributeFilterSql(input.attributes)}
         AND (${model}::text IS NULL OR NOT EXISTS (
           SELECT 1 FROM "search"."ProductEmbedding" pe
            WHERE pe."productId" = d."productId"
              AND pe."model" = ${model}::text
              AND pe."embedding" IS NOT NULL
         ))
         AND to_tsvector('russian', d."document") @@ q
       ORDER BY "score" DESC,
                d."publishedAt" DESC NULLS LAST,
                d."productId" ASC
       LIMIT ${input.limit}
    `;

    return rows.map(toSearchRow);
  }

  async findSimilar(input: SimilarSearchInput): Promise<SearchRow[]> {
    if (input.shopIds.length === 0) {
      return [];
    }

    // Вектор берётся из БД: модель при запросе «похожих» не вызывается.
    const categoryPath = input.categoryPath ?? null;
    const minPriceMinor = input.minPriceMinor ?? null;
    const maxPriceMinor = input.maxPriceMinor ?? null;

    const rows = await this.prisma.$queryRaw<RawSearchRow[]>`
      WITH source AS (
        SELECT "embedding" AS "vector"
          FROM "search"."ProductEmbedding"
         WHERE "productId" = ${input.productId} AND "model" = ${input.model}
      )
      SELECT d."productId"      AS "productId",
             d."shopId"         AS "shopId",
             d."title"          AS "title",
             d."slug"           AS "slug",
             d."priceFromMinor" AS "priceFromMinor",
             d."imageCardUrls"  AS "imageUrls",
             d."imageThumbUrls" AS "imageThumbUrls",
             d."publishedAt"    AS "publishedAt",
             1 - (e."embedding" <=> source."vector") AS "score"
        FROM "search"."ProductSearchDoc" d
        JOIN "search"."ProductEmbedding" e
          ON e."productId" = d."productId" AND e."model" = ${input.model}
        CROSS JOIN source
       WHERE d."productId" <> ${input.productId}
         AND d."isPublished"
         AND NOT d."isHidden"
         ${HIDDEN_CATEGORY_FILTER}
         AND d."shopId" IN (${Prisma.join(input.shopIds)})
         AND (${!input.inStock}::boolean OR d."inStock")
         AND (${categoryPath}::text IS NULL OR d."categoryPath" LIKE ${categoryPath}::text || '%')
         AND (${minPriceMinor}::int IS NULL OR d."priceFromMinor" >= ${minPriceMinor}::int)
         AND (${maxPriceMinor}::int IS NULL OR d."priceFromMinor" <= ${maxPriceMinor}::int)
         ${attributeFilterSql(input.attributes)}
         AND (1 - (e."embedding" <=> source."vector")) >= ${input.threshold}::float8
       ORDER BY e."embedding" <=> source."vector" ASC,
                d."publishedAt" DESC NULLS LAST,
                d."productId" ASC
       LIMIT ${input.limit}
    `;

    return rows.map(toSearchRow);
  }

  async recordInteractions(input: RecordInteractionsInput): Promise<void> {
    if (input.productIds.length === 0) {
      return;
    }

    // Дубликаты не схлопываем: это история. Окно и «лучший сигнал на товар»
    // применяются при чтении (MVP §7.6).
    await this.prisma.userInteraction.createMany({
      data: input.productIds.map((productId) => ({
        userId: input.userId,
        productId,
        kind: input.kind,
      })),
    });
  }

  async replaceCartSignals(userId: string, productIds: readonly string[]): Promise<void> {
    const unique = [...new Set(productIds.filter((productId) => productId.length > 0))];

    await this.prisma.$transaction(async (tx) => {
      await tx.userProductSignal.updateMany({
        where:
          unique.length > 0
            ? { userId, inCart: true, productId: { notIn: unique } }
            : { userId, inCart: true },
        data: { inCart: false },
      });

      for (const productId of unique) {
        await tx.userProductSignal.upsert({
          where: { userId_productId: { userId, productId } },
          create: { userId, productId, inCart: true },
          update: { inCart: true },
        });
      }
    });
  }

  async markOrdered(userId: string, productIds: readonly string[]): Promise<void> {
    const unique = [...new Set(productIds.filter((productId) => productId.length > 0))];
    if (unique.length === 0) {
      return;
    }

    await this.prisma.$transaction(
      unique.map((productId) =>
        this.prisma.userProductSignal.upsert({
          where: { userId_productId: { userId, productId } },
          create: { userId, productId, ordered: true },
          update: { ordered: true },
        }),
      ),
    );
  }

  async findTasteRecommendations(input: TasteRecommendationsInput): Promise<SearchRow[]> {
    if (input.shopIds.length === 0) {
      return [];
    }

    // Исключения — из `UserProductSignal`: `search` не читает `cart.*`/`orders.*`.
    // Веса влияют на отбор товаров в окно, а не на усреднение: pgvector не умеет
    // взвешенное среднее, а свой агрегат ради MVP не нужен (MVP §7.6).
    const rows = await this.prisma.$queryRaw<RawSearchRow[]>`
      WITH ranked AS (
        SELECT ui."productId",
               ui."createdAt",
               (CASE ui."kind" WHEN 'ORDER' THEN 3 WHEN 'CART' THEN 2 ELSE 1 END) AS "w",
               ROW_NUMBER() OVER (
                 PARTITION BY ui."productId"
                 ORDER BY (CASE ui."kind" WHEN 'ORDER' THEN 3 WHEN 'CART' THEN 2 ELSE 1 END) DESC,
                          ui."createdAt" DESC
               ) AS "rn"
          FROM "search"."UserInteraction" ui
         WHERE ui."userId" = ${input.userId}
           AND ui."createdAt" > now() - interval '30 days'
      ),
      recent AS (
        SELECT "productId", "w", "createdAt"
          FROM ranked
         WHERE "rn" = 1
         ORDER BY "w" DESC, "createdAt" DESC
         LIMIT 50
      ),
      taste AS (
        SELECT avg(e."embedding") AS "vector"
          FROM recent r
          JOIN "search"."ProductEmbedding" e
            ON e."productId" = r."productId" AND e."model" = ${input.model}
      ),
      excluded AS (
        SELECT "productId" FROM recent
        UNION
        SELECT ups."productId"
          FROM "search"."UserProductSignal" ups
         WHERE ups."userId" = ${input.userId}
           AND (ups."inCart" OR ups."ordered")
      )
      SELECT d."productId"      AS "productId",
             d."shopId"         AS "shopId",
             d."title"          AS "title",
             d."slug"           AS "slug",
             d."priceFromMinor" AS "priceFromMinor",
             d."imageCardUrls"  AS "imageUrls",
             d."imageThumbUrls" AS "imageThumbUrls",
             d."publishedAt"    AS "publishedAt",
             1 - (e."embedding" <=> t."vector") AS "score"
        FROM taste t
        JOIN "search"."ProductEmbedding" e ON e."model" = ${input.model}
        JOIN "search"."ProductSearchDoc" d ON d."productId" = e."productId"
       WHERE t."vector" IS NOT NULL
         AND d."isPublished"
         AND NOT d."isHidden"
         AND d."inStock"
         AND d."shopId" IN (${Prisma.join(input.shopIds)})
         AND d."productId" NOT IN (SELECT "productId" FROM excluded)
       ORDER BY e."embedding" <=> t."vector" ASC,
                d."publishedAt" DESC NULLS LAST,
                d."productId" ASC
       LIMIT ${input.limit}
    `;

    return rows.map(toSearchRow);
  }

  async findPopularRecommendations(input: PopularRecommendationsInput): Promise<SearchRow[]> {
    if (input.shopIds.length === 0) {
      return [];
    }

    // Популярное читает свою проекцию: при выключенном AI документ всё равно есть,
    // а векторы не нужны — витрина обязана работать (MVP §7.7).
    const rows = await this.prisma.$queryRaw<RawSearchRow[]>`
      WITH ranked AS (
        SELECT ui."productId",
               ui."createdAt",
               (CASE ui."kind" WHEN 'ORDER' THEN 3 WHEN 'CART' THEN 2 ELSE 1 END) AS "w",
               ROW_NUMBER() OVER (
                 PARTITION BY ui."productId"
                 ORDER BY (CASE ui."kind" WHEN 'ORDER' THEN 3 WHEN 'CART' THEN 2 ELSE 1 END) DESC,
                          ui."createdAt" DESC
               ) AS "rn"
          FROM "search"."UserInteraction" ui
         WHERE ui."userId" = ${input.userId}
           AND ui."createdAt" > now() - interval '30 days'
      ),
      recent AS (
        SELECT "productId"
          FROM ranked
         WHERE "rn" = 1
         ORDER BY "w" DESC, "createdAt" DESC
         LIMIT 50
      ),
      excluded AS (
        SELECT "productId" FROM recent
        UNION
        SELECT ups."productId"
          FROM "search"."UserProductSignal" ups
         WHERE ups."userId" = ${input.userId}
           AND (ups."inCart" OR ups."ordered")
      )
      SELECT d."productId"      AS "productId",
             d."shopId"         AS "shopId",
             d."title"          AS "title",
             d."slug"           AS "slug",
             d."priceFromMinor" AS "priceFromMinor",
             d."imageCardUrls"  AS "imageUrls",
             d."imageThumbUrls" AS "imageThumbUrls",
             d."publishedAt"    AS "publishedAt",
             0::float8          AS "score"
        FROM "search"."ProductSearchDoc" d
       WHERE d."isPublished"
         AND NOT d."isHidden"
         ${HIDDEN_CATEGORY_FILTER}
         AND d."inStock"
         AND d."shopId" IN (${Prisma.join(input.shopIds)})
         AND d."productId" NOT IN (SELECT "productId" FROM excluded)
       ORDER BY d."salesCount" DESC,
                d."publishedAt" DESC NULLS LAST,
                d."productId" ASC
       LIMIT ${input.limit}
    `;

    return rows.map(toSearchRow);
  }

  async deleteInteractionsBefore(before: Date): Promise<number> {
    const result = await this.prisma.userInteraction.deleteMany({
      where: { createdAt: { lt: before } },
    });
    return result.count;
  }

  async deleteFinishedJobsBefore(before: Date): Promise<number> {
    const result = await this.prisma.embeddingJob.deleteMany({
      where: { status: { in: ['DONE', 'FAILED'] }, updatedAt: { lt: before } },
    });
    return result.count;
  }

  async findSynonyms(): Promise<SearchSynonymRecord[]> {
    const rows = await this.prisma.searchSynonym.findMany({
      where: { isActive: true },
      select: { term: true, canonical: true, kind: true },
    });
    return rows.map((row) => ({ term: row.term, canonical: row.canonical, kind: row.kind }));
  }

  async findTrigramSynonyms(
    terms: readonly string[],
    threshold: number,
  ): Promise<ReadonlyMap<string, string>> {
    const unique = [...new Set(terms.filter((term) => term.length >= 3))];
    if (unique.length === 0) {
      return new Map();
    }

    // `pg_trgm` (этап 5.1): словарь маленький, поэтому точный перебор по similarity
    // дешевле GIN-индекса и даёт управляемый порог из конфига.
    const values = Prisma.join(unique.map((term) => Prisma.sql`(${term})`));
    const rows = await this.prisma.$queryRaw<{ term: string; canonical: string }[]>`
      WITH input("term") AS (VALUES ${values})
      SELECT i."term" AS "term", s."canonical" AS "canonical"
        FROM input i
        JOIN LATERAL (
          SELECT "canonical"
            FROM "ai"."SearchSynonym"
           WHERE "isActive"
             AND similarity("term", i."term") >= ${threshold}::float8
           ORDER BY similarity("term", i."term") DESC
           LIMIT 1
        ) s ON true
    `;
    return new Map(rows.map((row) => [row.term, row.canonical]));
  }

  async saveSearchQuery(input: SaveSearchQueryInput): Promise<void> {
    await this.prisma.searchQuery.create({
      data: {
        raw: input.raw,
        normalized: input.normalized,
        intent: input.intent,
        attributes: input.attributes as unknown as Prisma.InputJsonValue,
        confidence: input.confidence,
        expiresAt: input.expiresAt,
      },
    });
  }

  async findPopularQueries(prefix: string, limit: number): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<{ normalized: string }[]>`
      SELECT "normalized"
        FROM "ai"."SearchQuery"
       WHERE "expiresAt" > now()
         AND "normalized" LIKE ${`${escapeLike(prefix)}%`} ESCAPE '\\'
       GROUP BY "normalized"
       ORDER BY count(*) DESC, max("createdAt") DESC
       LIMIT ${limit}
    `;
    return rows.map((row) => row.normalized);
  }

  async findSuggestCategories(
    prefix: string,
    limit: number,
  ): Promise<{ readonly slug: string; readonly name: string }[]> {
    return this.prisma.searchCategory.findMany({
      where: {
        isActive: true,
        OR: [
          { name: { startsWith: prefix, mode: 'insensitive' } },
          { slug: { startsWith: prefix, mode: 'insensitive' } },
        ],
      },
      select: { slug: true, name: true },
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
      take: limit,
    });
  }

  async deleteExpiredSearchQueries(before: Date): Promise<number> {
    const result = await this.prisma.searchQuery.deleteMany({
      where: { expiresAt: { lt: before } },
    });
    return result.count;
  }

  async saveImageReference(input: SaveImageReferenceInput): Promise<string> {
    // Вектор пишется сырым SQL: Prisma не принимает `vector` в параметрах (MVP §7.5).
    const vector = input.vector ? toVectorLiteral(input.vector) : null;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO "ai"."ImageReference"
        ("id", "userId", "guestSessionId", "mediaId", "model", "embedding", "features",
         "status", "expiresAt", "createdAt", "updatedAt")
      VALUES
        (gen_random_uuid()::text,
         ${input.owner.userId ?? null},
         ${input.owner.guestSessionId ?? null},
         ${input.mediaId},
         ${input.model},
         ${vector}::vector,
         ${JSON.stringify(input.features)}::jsonb,
         'READY'::"ai"."ImageReferenceStatus",
         ${input.expiresAt},
         now(),
         now())
      RETURNING "id"
    `;
    const id = rows[0]?.id;
    if (!id) {
      throw new Error('IMAGE_REFERENCE_NOT_SAVED');
    }
    return id;
  }

  async findImageReference(id: string): Promise<ImageReferenceRecord | null> {
    const rows = await this.prisma.$queryRaw<RawImageReferenceRow[]>`
      SELECT "id", "userId", "guestSessionId", "mediaId", "model", "features", "status",
             "expiresAt", "embedding"::text AS "embedding"
        FROM "ai"."ImageReference"
       WHERE "id" = ${id}
    `;
    const row = rows[0];
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      userId: row.userId,
      guestSessionId: row.guestSessionId,
      mediaId: row.mediaId,
      model: row.model,
      features: toImageFeatures(row.features),
      status: row.status as ImageReferenceStatus,
      expiresAt: row.expiresAt,
      vector: parseVector(row.embedding),
    };
  }

  async deleteImageReference(id: string): Promise<void> {
    await this.prisma.imageReference.deleteMany({ where: { id } });
  }

  async findExpiredImageReferences(before: Date, limit: number): Promise<ExpiredImageReference[]> {
    const rows = await this.prisma.imageReference.findMany({
      where: { expiresAt: { lt: before } },
      select: { id: true, mediaId: true },
      orderBy: { expiresAt: 'asc' },
      take: limit,
    });
    return rows.map((row) => ({ id: row.id, mediaId: row.mediaId }));
  }

  async findCategoryPath(slug: string): Promise<string | null> {
    const row = await this.prisma.searchCategory.findUnique({
      where: { slug },
      select: { path: true, isActive: true },
    });
    // Скрытая категория для витрины не существует: фильтр по ней — `404 CATEGORY_NOT_FOUND`.
    return row?.isActive ? row.path : null;
  }

  async productExists(productId: string): Promise<boolean> {
    const row = await this.prisma.productSearchDoc.findUnique({
      where: { productId },
      select: { productId: true },
    });
    return row !== null;
  }

  async findProductShopId(productId: string): Promise<string | null> {
    const row = await this.prisma.productSearchDoc.findUnique({
      where: { productId },
      select: { shopId: true },
    });
    return row?.shopId ?? null;
  }

  async assertEmbeddingDimensions(expected: number): Promise<void> {
    // Проверяются обе векторные колонки: товарный вектор и вектор референса
    // визуального поиска (этап 5.2) обязаны жить в одном пространстве.
    const rows = await this.prisma.$queryRaw<DimensionRow[]>`
      SELECT a."atttypmod" AS "dims"
        FROM pg_attribute a
        JOIN pg_class c ON c."oid" = a."attrelid"
        JOIN pg_namespace n ON n."oid" = c."relnamespace"
       WHERE a."attnum" > 0
         AND a."attname" = 'embedding'
         AND (
           (n."nspname" = 'search' AND c."relname" = 'ProductEmbedding')
           OR (n."nspname" = 'ai' AND c."relname" = 'ImageReference')
         )
    `;

    if (rows.length !== 2) {
      throw new Error(
        `EMBEDDING_DIMENSIONS_MISMATCH: ожидались колонки vector в search.ProductEmbedding и ai.ImageReference, найдено ${rows.length}`,
      );
    }
    for (const row of rows) {
      if (row.dims !== expected) {
        throw new Error(
          `EMBEDDING_DIMENSIONS_MISMATCH: в БД vector(${String(row.dims)}), в конфиге ${expected}`,
        );
      }
    }
  }
}

/**
 * Скрытая ветка `SearchCategory.isActive = false` исключает документы из выдачи:
 * путь категории документа совпадает с путём скрытой категории или вложен в него.
 * Условие общее для векторного поиска, FTS, «похожих» и популярного.
 */
const HIDDEN_CATEGORY_FILTER = Prisma.sql`AND NOT EXISTS (
  SELECT 1 FROM "search"."SearchCategory" sc
   WHERE sc."isActive" = false
     AND d."categoryPath" LIKE sc."path" || '%'
)`;

/**
 * Фильтр по характеристикам (этап 5.1): `AND` между кодами, `OR` внутри кода.
 * Значения лежат в `ProductSearchDoc.attributes` (`{ "material": ["keramika"] }`),
 * поэтому `search` не читает `catalog.ProductAttribute`.
 */
function attributeFilterSql(filters: readonly SearchAttributeFilter[] | undefined): Prisma.Sql {
  if (!filters || filters.length === 0) {
    return Prisma.empty;
  }
  return Prisma.join(
    filters.map(
      (filter) =>
        Prisma.sql`AND (d."attributes" -> ${filter.code} ?| ARRAY[${Prisma.join(filter.values)}]::text[])`,
    ),
    ' ',
  );
}

function toSearchRow(row: RawSearchRow): SearchRow {
  return {
    productId: row.productId,
    shopId: row.shopId,
    title: row.title,
    slug: row.slug,
    priceFromMinor: row.priceFromMinor,
    imageUrls: row.imageUrls,
    imageThumbUrls: row.imageThumbUrls,
    publishedAt: row.publishedAt,
    // Нулевой вектор даёт NaN в косинусе: такая строка не должна ломать сортировку в UI.
    score: row.score !== null && Number.isFinite(row.score) ? row.score : 0,
  };
}

function asTransaction(tx: DbTransaction): Prisma.TransactionClient {
  return tx as unknown as Prisma.TransactionClient;
}

function toVectorLiteral(vector: readonly number[]): string {
  if (vector.length === 0 || !vector.every((value) => Number.isFinite(value))) {
    throw new Error('EMBEDDING_INVALID_VECTOR: вектор пуст или содержит NaN');
  }
  return `[${vector.join(',')}]`;
}

/** `embedding::text` из pgvector (`[0.1,0.2,…]`) → числа; `null` — вектора нет. */
function parseVector(text: string | null): number[] | null {
  if (text === null || text.length === 0) {
    return null;
  }
  const values = text
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((value) => Number.parseFloat(value));
  return values.every((value) => Number.isFinite(value)) ? values : null;
}

/** Признаки изображения из JSONB: только записи ожидаемой формы. */
function toImageFeatures(value: Prisma.JsonValue): ImageFeature[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const features: ImageFeature[] = [];
  for (const item of value) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }
    const record = item as Record<string, unknown>;
    const code = typeof record.code === 'string' ? record.code : '';
    const name = typeof record.name === 'string' ? record.name : '';
    const featureValue = typeof record.value === 'string' ? record.value : '';
    const slug = typeof record.slug === 'string' ? record.slug : '';
    const confidence = typeof record.confidence === 'number' ? record.confidence : 0;
    if (code.length === 0 || featureValue.length === 0) {
      continue;
    }
    features.push({ code, name, value: featureValue, slug, confidence });
  }
  return features;
}

function toDocumentVariants(value: Prisma.JsonValue): DocumentVariant[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: DocumentVariant[] = [];
  for (const item of value) {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) {
      continue;
    }
    const record = item as Record<string, unknown>;
    const title = typeof record.title === 'string' ? record.title : '';
    if (title.length === 0) {
      continue;
    }
    result.push({ title, attributes: toStringRecord(record.attributes) });
  }
  return result;
}

function toStringRecord(value: unknown): Record<string, string> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'string') {
      result[key] = item;
    }
  }
  return result;
}

function truncateError(error: string): string {
  return error.length > 1000 ? `${error.slice(0, 1000)}…` : error;
}

/** Экранирует спецсимволы `LIKE`: запрос приходит от пользователя. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

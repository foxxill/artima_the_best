import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { EmbeddingSource } from '../domain/document-source.js';
import type {
  PopularRecommendationsInput,
  RecordInteractionsInput,
  TasteRecommendationsInput,
} from '../domain/recommendation.entity.js';
import type {
  SearchRow,
  SimilarSearchInput,
  TextSearchInput,
  VectorSearchInput,
} from '../domain/search-result.entity.js';
import {
  SearchRepository,
  type ClaimedEmbeddingJob,
  type SaveEmbeddingInput,
} from '../domain/search.repository.js';

interface SourceRow {
  readonly id: string;
  readonly shopId: string;
  readonly title: string;
  readonly description: string;
  readonly materials: string[];
  readonly tags: string[];
  readonly priceFromMinor: number;
  readonly status: string;
  readonly isHidden: boolean;
  readonly publishedAt: Date | null;
  readonly categoryPath: string | null;
  readonly inStock: boolean;
  readonly variants: { readonly title: string; readonly attributes: unknown }[] | null;
}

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
  readonly publishedAt: Date | null;
  readonly score: number | null;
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

  async loadSource(productId: string): Promise<EmbeddingSource | null> {
    // MVP: cross-module read — `search` читает `catalog.*` напрямую (MVP §4).
    const rows = await this.prisma.$queryRaw<SourceRow[]>`
      SELECT p."id",
             p."shopId",
             p."title",
             p."description",
             p."materials",
             p."tags",
             p."priceFromMinor",
             p."status"::text AS "status",
             p."isHidden",
             p."publishedAt",
             cat."path" AS "categoryPath",
             EXISTS (
               SELECT 1 FROM "catalog"."ProductVariant" v
                WHERE v."productId" = p."id" AND v."isActive"
                  AND (v."stockQty" IS NULL OR v."stockQty" - v."reservedQty" > 0)
             ) AS "inStock",
             COALESCE((
               SELECT json_agg(
                        json_build_object('title', v."title", 'attributes', v."attributes")
                        ORDER BY v."isDefault" DESC, v."createdAt" ASC
                      )
                 FROM "catalog"."ProductVariant" v
                WHERE v."productId" = p."id" AND v."isActive"
             ), '[]'::json) AS "variants"
        FROM "catalog"."Product" p
        JOIN LATERAL (
          WITH RECURSIVE chain AS (
            SELECT c0."id", c0."parentId", c0."name", 0 AS "depth"
              FROM "catalog"."Category" c0
             WHERE c0."id" = p."categoryId"
            UNION ALL
            SELECT parent."id", parent."parentId", parent."name", chain."depth" + 1
              FROM "catalog"."Category" parent
              JOIN chain ON parent."id" = chain."parentId"
          )
          SELECT string_agg("name", ' / ' ORDER BY "depth" DESC) AS "path" FROM chain
        ) cat ON true
       WHERE p."id" = ${productId}
    `;

    const row = rows[0];
    if (!row) {
      return null;
    }

    return {
      productId: row.id,
      shopId: row.shopId,
      title: row.title,
      description: row.description,
      materials: row.materials,
      tags: row.tags,
      categoryPath: row.categoryPath ?? '',
      variants: (row.variants ?? []).map((variant) => ({
        title: variant.title,
        attributes: toStringRecord(variant.attributes),
      })),
      priceFromMinor: row.priceFromMinor,
      inStock: row.inStock,
      isPublished: row.status === 'PUBLISHED',
      isHidden: row.isHidden,
      publishedAt: row.publishedAt,
    };
  }

  async findDocSourceHash(productId: string): Promise<string | null> {
    const rows = await this.prisma.$queryRaw<{ sourceHash: string }[]>`
      SELECT "sourceHash" FROM "search"."ProductSearchDoc" WHERE "productId" = ${productId}
    `;
    return rows[0]?.sourceHash ?? null;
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

  async saveDocAndEmbedding(input: SaveEmbeddingInput): Promise<void> {
    const { source } = input;

    await this.prisma.$transaction(async (tx) => {
      await tx.productSearchDoc.upsert({
        where: { productId: source.productId },
        create: {
          productId: source.productId,
          shopId: source.shopId,
          categoryPath: source.categoryPath,
          title: source.title,
          document: input.document,
          priceFromMinor: source.priceFromMinor,
          inStock: source.inStock,
          isPublished: source.isPublished,
          isHidden: source.isHidden,
          sourceHash: input.sourceHash,
          publishedAt: source.publishedAt,
        },
        update: {
          shopId: source.shopId,
          categoryPath: source.categoryPath,
          title: source.title,
          document: input.document,
          priceFromMinor: source.priceFromMinor,
          inStock: source.inStock,
          isPublished: source.isPublished,
          isHidden: source.isHidden,
          sourceHash: input.sourceHash,
          publishedAt: source.publishedAt,
        },
      });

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

  async refreshProjection(productId: string, tx?: DbTransaction): Promise<void> {
    // Проекция без вызова модели: цена, наличие, публикация и скрытие (§7.3.1).
    const sql = `
      UPDATE "search"."ProductSearchDoc" d
         SET "priceFromMinor" = p."priceFromMinor",
             "inStock" = EXISTS (
               SELECT 1 FROM "catalog"."ProductVariant" v
                WHERE v."productId" = p."id" AND v."isActive"
                  AND (v."stockQty" IS NULL OR v."stockQty" - v."reservedQty" > 0)
             ),
             "isPublished" = (p."status" = 'PUBLISHED'),
             "isHidden" = p."isHidden",
             "updatedAt" = now()
        FROM "catalog"."Product" p
       WHERE d."productId" = p."id" AND p."id" = $1
    `;
    const db = tx ? asTransaction(tx) : this.prisma;
    await db.$executeRawUnsafe(sql, productId);
  }

  async searchByVector(input: VectorSearchInput): Promise<SearchRow[]> {
    if (input.shopIds.length === 0) {
      return [];
    }

    // MVP: cross-module read — slug, картинки и путь категории берутся JOIN-ом (§4).
    // Порог не применяется: в поиске важен порядок, а не отсечение (MVP §7.5).
    const vector = toVectorLiteral(input.vector);
    const categoryPath = input.categoryPath ?? null;
    const minPriceMinor = input.minPriceMinor ?? null;
    const maxPriceMinor = input.maxPriceMinor ?? null;

    const rows = await this.prisma.$queryRaw<RawSearchRow[]>`
      SELECT d."productId"      AS "productId",
             d."shopId"         AS "shopId",
             d."title"          AS "title",
             p."slug"           AS "slug",
             d."priceFromMinor" AS "priceFromMinor",
             p."imageUrls"      AS "imageUrls",
             d."publishedAt"    AS "publishedAt",
             1 - (e."embedding" <=> ${vector}::vector) AS "score"
        FROM "search"."ProductSearchDoc" d
        JOIN "search"."ProductEmbedding" e
          ON e."productId" = d."productId" AND e."model" = ${input.model}
        JOIN "catalog"."Product" p ON p."id" = d."productId"
        JOIN "catalog"."Category" c ON c."id" = p."categoryId"
       WHERE d."isPublished"
         AND NOT d."isHidden"
         AND d."shopId" IN (${Prisma.join(input.shopIds)})
         AND (${!input.inStock}::boolean OR d."inStock")
         AND (${categoryPath}::text IS NULL OR c."path" LIKE ${categoryPath}::text || '%')
         AND (${minPriceMinor}::int IS NULL OR d."priceFromMinor" >= ${minPriceMinor}::int)
         AND (${maxPriceMinor}::int IS NULL OR d."priceFromMinor" <= ${maxPriceMinor}::int)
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

    const rows = await this.prisma.$queryRaw<RawSearchRow[]>`
      SELECT d."productId"      AS "productId",
             d."shopId"         AS "shopId",
             d."title"          AS "title",
             p."slug"           AS "slug",
             d."priceFromMinor" AS "priceFromMinor",
             p."imageUrls"      AS "imageUrls",
             d."publishedAt"    AS "publishedAt",
             ts_rank_cd(to_tsvector('russian', d."document"), q) AS "score"
        FROM "search"."ProductSearchDoc" d
        JOIN "catalog"."Product" p ON p."id" = d."productId"
        JOIN "catalog"."Category" c ON c."id" = p."categoryId"
        CROSS JOIN plainto_tsquery('russian', ${input.query}) AS q
       WHERE d."isPublished"
         AND NOT d."isHidden"
         AND d."shopId" IN (${Prisma.join(input.shopIds)})
         AND (${!input.inStock}::boolean OR d."inStock")
         AND (${categoryPath}::text IS NULL OR c."path" LIKE ${categoryPath}::text || '%')
         AND (${minPriceMinor}::int IS NULL OR d."priceFromMinor" >= ${minPriceMinor}::int)
         AND (${maxPriceMinor}::int IS NULL OR d."priceFromMinor" <= ${maxPriceMinor}::int)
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
             p."slug"           AS "slug",
             d."priceFromMinor" AS "priceFromMinor",
             p."imageUrls"      AS "imageUrls",
             d."publishedAt"    AS "publishedAt",
             1 - (e."embedding" <=> source."vector") AS "score"
        FROM "search"."ProductSearchDoc" d
        JOIN "search"."ProductEmbedding" e
          ON e."productId" = d."productId" AND e."model" = ${input.model}
        JOIN "catalog"."Product" p ON p."id" = d."productId"
        JOIN "catalog"."Category" c ON c."id" = p."categoryId"
        CROSS JOIN source
       WHERE d."productId" <> ${input.productId}
         AND d."isPublished"
         AND NOT d."isHidden"
         AND d."shopId" IN (${Prisma.join(input.shopIds)})
         AND (${!input.inStock}::boolean OR d."inStock")
         AND (${categoryPath}::text IS NULL OR c."path" LIKE ${categoryPath}::text || '%')
         AND (${minPriceMinor}::int IS NULL OR d."priceFromMinor" >= ${minPriceMinor}::int)
         AND (${maxPriceMinor}::int IS NULL OR d."priceFromMinor" <= ${maxPriceMinor}::int)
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

  async findTasteRecommendations(input: TasteRecommendationsInput): Promise<SearchRow[]> {
    if (input.shopIds.length === 0) {
      return [];
    }

    // MVP: cross-module read — `cart.*` и `orders.*` читаются только `search` (MVP §4).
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
        SELECT ci."productId"
          FROM "cart"."CartItem" ci
          JOIN "cart"."Cart" c ON c."id" = ci."cartId"
         WHERE c."userId" = ${input.userId}
        UNION
        SELECT oi."productId"
          FROM "orders"."OrderItem" oi
          JOIN "orders"."Order" o ON o."id" = oi."orderId"
         WHERE o."buyerUserId" = ${input.userId}
           AND o."status" IN ('PAID', 'SHIPPED', 'COMPLETED')
      )
      SELECT d."productId"      AS "productId",
             d."shopId"         AS "shopId",
             d."title"          AS "title",
             p."slug"           AS "slug",
             d."priceFromMinor" AS "priceFromMinor",
             p."imageUrls"      AS "imageUrls",
             d."publishedAt"    AS "publishedAt",
             1 - (e."embedding" <=> t."vector") AS "score"
        FROM taste t
        JOIN "search"."ProductEmbedding" e ON e."model" = ${input.model}
        JOIN "search"."ProductSearchDoc" d ON d."productId" = e."productId"
        JOIN "catalog"."Product" p ON p."id" = d."productId"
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

    // Популярное читает `catalog.Product`, а не проекцию: при выключенном AI
    // документов и векторов может не быть, но витрина обязана работать (MVP §7.7).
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
        SELECT ci."productId"
          FROM "cart"."CartItem" ci
          JOIN "cart"."Cart" c ON c."id" = ci."cartId"
         WHERE c."userId" = ${input.userId}
        UNION
        SELECT oi."productId"
          FROM "orders"."OrderItem" oi
          JOIN "orders"."Order" o ON o."id" = oi."orderId"
         WHERE o."buyerUserId" = ${input.userId}
           AND o."status" IN ('PAID', 'SHIPPED', 'COMPLETED')
      )
      SELECT p."id"             AS "productId",
             p."shopId"         AS "shopId",
             p."title"          AS "title",
             p."slug"           AS "slug",
             p."priceFromMinor" AS "priceFromMinor",
             p."imageUrls"      AS "imageUrls",
             p."publishedAt"    AS "publishedAt",
             0::float8          AS "score"
        FROM "catalog"."Product" p
       WHERE p."status" = 'PUBLISHED'
         AND NOT p."isHidden"
         AND p."shopId" IN (${Prisma.join(input.shopIds)})
         AND EXISTS (
           SELECT 1
             FROM "catalog"."ProductVariant" v
            WHERE v."productId" = p."id"
              AND v."isActive"
              AND (v."stockQty" IS NULL OR v."stockQty" - v."reservedQty" > 0)
         )
         AND p."id" NOT IN (SELECT "productId" FROM excluded)
       ORDER BY p."salesCount" DESC,
                p."publishedAt" DESC NULLS LAST,
                p."id" ASC
       LIMIT ${input.limit}
    `;

    return rows.map(toSearchRow);
  }

  async findCategoryPath(slug: string): Promise<string | null> {
    // MVP: cross-module read (MVP §4).
    const rows = await this.prisma.$queryRaw<{ path: string }[]>`
      SELECT "path" FROM "catalog"."Category" WHERE "slug" = ${slug}
    `;
    return rows[0]?.path ?? null;
  }

  async productExists(productId: string): Promise<boolean> {
    // MVP: cross-module read (MVP §4).
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "catalog"."Product" WHERE "id" = ${productId}
    `;
    return rows.length > 0;
  }

  async assertEmbeddingDimensions(expected: number): Promise<void> {    const rows = await this.prisma.$queryRaw<DimensionRow[]>`
      SELECT a."atttypmod" AS "dims"
        FROM pg_attribute a
        JOIN pg_class c ON c."oid" = a."attrelid"
        JOIN pg_namespace n ON n."oid" = c."relnamespace"
       WHERE n."nspname" = 'search'
         AND c."relname" = 'ProductEmbedding'
         AND a."attname" = 'embedding'
         AND a."attnum" > 0
    `;

    const actual = rows[0]?.dims ?? null;
    if (actual !== expected) {
      throw new Error(
        `EMBEDDING_DIMENSIONS_MISMATCH: в БД vector(${String(actual)}), в конфиге ${expected}`,
      );
    }
  }
}

function toSearchRow(row: RawSearchRow): SearchRow {
  return {
    productId: row.productId,
    shopId: row.shopId,
    title: row.title,
    slug: row.slug,
    priceFromMinor: row.priceFromMinor,
    imageUrls: row.imageUrls,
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

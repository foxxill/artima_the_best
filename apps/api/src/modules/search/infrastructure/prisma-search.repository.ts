import { Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../shared/database/prisma.service.js';
import type { DbTransaction } from '../../../shared/kernel/persistence/transaction.js';
import type { EmbeddingSource } from '../domain/document-source.js';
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

  async assertEmbeddingDimensions(expected: number): Promise<void> {
    const rows = await this.prisma.$queryRaw<DimensionRow[]>`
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

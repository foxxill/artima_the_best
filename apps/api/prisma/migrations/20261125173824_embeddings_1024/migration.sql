-- Размерность векторов 2048 -> 1024: `embed-5-fast` принимает `dimensions`.
-- Векторы производные, поэтому старые значения удаляем и пересчитываем.

DELETE FROM "search"."ProductEmbedding";

ALTER TABLE "search"."ProductEmbedding"
  ALTER COLUMN "embedding" TYPE vector(1024) USING NULL::vector(1024);

-- Повторно ставим задачи всем опубликованным товарам: после смены размерности
-- sourceHash не совпадёт, и воркер пересчитает вектор без ручного backfill.
INSERT INTO "search"."EmbeddingJob"
  ("id", "dedupeKey", "productId", "status", "attempts", "runAfter", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, 'text:' || p."id", p."id", 'PENDING', 0, now(), now(), now()
  FROM "catalog"."Product" p
 WHERE p."status" = 'PUBLISHED'
ON CONFLICT ("dedupeKey") DO UPDATE
   SET "status" = 'PENDING', "runAfter" = now(), "attempts" = 0,
       "lastError" = NULL, "updatedAt" = now();
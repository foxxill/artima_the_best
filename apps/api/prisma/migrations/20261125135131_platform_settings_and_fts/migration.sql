-- CreateTable
CREATE TABLE "platform"."PlatformSetting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("key")
);

-- Индекс для выдачи без AI (MVP §7.5): запрос обязан использовать ту же функцию
-- и конфигурацию — `to_tsvector('russian', "document")`, иначе планировщик
-- индекс не применит.
CREATE INDEX "ProductSearchDoc_document_fts_idx"
    ON "search"."ProductSearchDoc"
    USING GIN (to_tsvector('russian', "document"));

-- Порог «похожих» меняется без релиза: значение читает `platform` (MVP §7.5).
INSERT INTO "platform"."PlatformSetting" ("key", "value", "updatedAt")
VALUES ('similar_threshold', '0.75'::jsonb, now())
ON CONFLICT ("key") DO NOTHING;

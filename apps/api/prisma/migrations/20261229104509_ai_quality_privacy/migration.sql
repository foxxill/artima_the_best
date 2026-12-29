-- AlterTable
ALTER TABLE "ai"."SearchQuery" ADD COLUMN     "resultCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "shownShopIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "userId" TEXT;

-- AlterTable
ALTER TABLE "identity"."Account" ADD COLUMN     "aiTrainingOptIn" BOOLEAN;

-- CreateTable
CREATE TABLE "ai"."SearchQualitySnapshot" (
    "id" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "queries" INTEGER NOT NULL DEFAULT 0,
    "zeroResultQueries" INTEGER NOT NULL DEFAULT 0,
    "zeroResultRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "feedbackTotal" INTEGER NOT NULL DEFAULT 0,
    "feedbackNotRelevant" INTEGER NOT NULL DEFAULT 0,
    "notRelevantRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "newBrandShare" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "concentration" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ndcg" DOUBLE PRECISION,
    "brands" JSONB NOT NULL DEFAULT '[]',
    "topQueries" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SearchQualitySnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai"."SearchGoldenQuery" (
    "id" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "expectedIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "note" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SearchGoldenQuery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SearchQualitySnapshot_createdAt_idx" ON "ai"."SearchQualitySnapshot"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SearchQualitySnapshot_periodStart_periodEnd_key" ON "ai"."SearchQualitySnapshot"("periodStart", "periodEnd");

-- CreateIndex
CREATE UNIQUE INDEX "SearchGoldenQuery_query_key" ON "ai"."SearchGoldenQuery"("query");

-- CreateIndex
CREATE INDEX "SearchQuery_userId_idx" ON "ai"."SearchQuery"("userId");

-- Инварианты (этап 5.3): период среза не пустой и не перевёрнут, доли и NDCG лежат
-- в [0, 1], счётчики не отрицательные; golden set не хранит пустой запрос.
ALTER TABLE "ai"."SearchQualitySnapshot"
  ADD CONSTRAINT "SearchQualitySnapshot_period_chk" CHECK ("periodEnd" > "periodStart");
ALTER TABLE "ai"."SearchQualitySnapshot"
  ADD CONSTRAINT "SearchQualitySnapshot_rates_chk" CHECK (
    "zeroResultRate" >= 0 AND "zeroResultRate" <= 1
    AND "notRelevantRate" >= 0 AND "notRelevantRate" <= 1
    AND "newBrandShare" >= 0 AND "newBrandShare" <= 1
    AND "concentration" >= 0 AND "concentration" <= 1
    AND ("ndcg" IS NULL OR ("ndcg" >= 0 AND "ndcg" <= 1))
  );
ALTER TABLE "ai"."SearchQualitySnapshot"
  ADD CONSTRAINT "SearchQualitySnapshot_counts_chk" CHECK (
    "queries" >= 0 AND "zeroResultQueries" >= 0 AND "zeroResultQueries" <= "queries"
    AND "feedbackTotal" >= 0 AND "feedbackNotRelevant" >= 0
    AND "feedbackNotRelevant" <= "feedbackTotal"
    AND "impressions" >= 0
  );
ALTER TABLE "ai"."SearchGoldenQuery"
  ADD CONSTRAINT "SearchGoldenQuery_query_chk" CHECK ("query" <> '');
ALTER TABLE "ai"."SearchQuery"
  ADD CONSTRAINT "SearchQuery_result_chk" CHECK ("resultCount" >= 0);

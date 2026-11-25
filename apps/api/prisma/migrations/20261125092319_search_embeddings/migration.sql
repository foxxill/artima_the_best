-- CreateEnum
CREATE TYPE "search"."EmbeddingJobStatus" AS ENUM ('PENDING', 'RUNNING', 'DONE', 'FAILED');

-- CreateTable
CREATE TABLE "search"."ProductSearchDoc" (
    "productId" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "categoryPath" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "document" TEXT NOT NULL,
    "priceFromMinor" INTEGER NOT NULL,
    "inStock" BOOLEAN NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "isHidden" BOOLEAN NOT NULL DEFAULT false,
    "sourceHash" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductSearchDoc_pkey" PRIMARY KEY ("productId")
);

-- CreateTable
CREATE TABLE "search"."ProductEmbedding" (
    "productId" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "embedding" vector(2048),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductEmbedding_pkey" PRIMARY KEY ("productId","model")
);

-- CreateTable
CREATE TABLE "search"."EmbeddingJob" (
    "id" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "status" "search"."EmbeddingJobStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "runAfter" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmbeddingJob_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductSearchDoc_isPublished_isHidden_idx" ON "search"."ProductSearchDoc"("isPublished", "isHidden");

-- CreateIndex
CREATE INDEX "ProductSearchDoc_shopId_idx" ON "search"."ProductSearchDoc"("shopId");

-- CreateIndex
CREATE INDEX "ProductEmbedding_sourceHash_idx" ON "search"."ProductEmbedding"("sourceHash");

-- CreateIndex
CREATE UNIQUE INDEX "EmbeddingJob_dedupeKey_key" ON "search"."EmbeddingJob"("dedupeKey");

-- CreateIndex
CREATE INDEX "EmbeddingJob_status_runAfter_idx" ON "search"."EmbeddingJob"("status", "runAfter");

-- AlterTable
ALTER TABLE "search"."ProductSearchDoc"
  ADD COLUMN "description" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "imageCardUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "imageThumbUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "materials" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "salesCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "slug" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "sourceVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "tags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "variants" JSONB NOT NULL DEFAULT '[]',
  ALTER COLUMN "document" SET DEFAULT '',
  ALTER COLUMN "sourceHash" SET DEFAULT '';

-- CreateTable
CREATE TABLE "search"."SearchCategory" (
    "slug" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "name" TEXT NOT NULL DEFAULT '',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SearchCategory_pkey" PRIMARY KEY ("slug")
);

-- CreateTable
CREATE TABLE "search"."UserProductSignal" (
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "inCart" BOOLEAN NOT NULL DEFAULT false,
    "ordered" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserProductSignal_pkey" PRIMARY KEY ("userId","productId")
);

-- CreateIndex
CREATE INDEX "UserProductSignal_userId_inCart_ordered_idx" ON "search"."UserProductSignal"("userId", "inCart", "ordered");

-- CreateIndex
CREATE INDEX "ProductSearchDoc_categoryPath_idx" ON "search"."ProductSearchDoc"("categoryPath");

-- Backfill категорий: одноразовая миграция читает `catalog.Category`, runtime-код этого не делает.
INSERT INTO "search"."SearchCategory" ("slug", "path", "name", "updatedAt")
SELECT c."slug", c."path", c."name", now()
  FROM "catalog"."Category" c
ON CONFLICT ("slug") DO UPDATE
   SET "path" = EXCLUDED."path",
       "name" = EXCLUDED."name",
       "updatedAt" = now();

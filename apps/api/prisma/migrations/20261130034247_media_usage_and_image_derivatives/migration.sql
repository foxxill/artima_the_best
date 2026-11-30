-- AlterTable
ALTER TABLE "catalog"."Product"
  ADD COLUMN "imageCardUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "imageThumbUrls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

-- Backfill: существующие товары используют full как fallback, пока галерея
-- не пересохранена с media-производными.
UPDATE "catalog"."Product"
   SET "imageCardUrls" = "imageUrls",
       "imageThumbUrls" = "imageUrls";

-- CreateTable
CREATE TABLE "media"."MediaUsage" (
    "id" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "ownerType" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaUsage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MediaUsage_ownerType_ownerId_idx" ON "media"."MediaUsage"("ownerType", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaUsage_mediaId_ownerType_ownerId_key" ON "media"."MediaUsage"("mediaId", "ownerType", "ownerId");

-- AddForeignKey
ALTER TABLE "media"."MediaUsage" ADD CONSTRAINT "MediaUsage_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "media"."MediaAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill usage для уже привязанных к товарам файлов. Одноразовая миграция
-- читает `catalog.ProductImage`; runtime-код этого не делает (MVP §4).
INSERT INTO "media"."MediaUsage" ("id", "mediaId", "ownerUserId", "ownerType", "ownerId", "createdAt")
SELECT gen_random_uuid()::text, pi."mediaId", m."ownerUserId", 'PRODUCT', pi."productId", now()
  FROM "catalog"."ProductImage" pi
  JOIN "media"."MediaAsset" m ON m."id" = pi."mediaId"
 WHERE pi."mediaId" IS NOT NULL
ON CONFLICT ("mediaId", "ownerType", "ownerId") DO NOTHING;

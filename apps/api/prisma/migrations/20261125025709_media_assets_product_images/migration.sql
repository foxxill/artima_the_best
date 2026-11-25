-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "media";

-- CreateEnum
CREATE TYPE "media"."MediaStatus" AS ENUM ('PENDING', 'UPLOADED', 'READY', 'FAILED', 'DELETED');

-- CreateEnum
CREATE TYPE "media"."MediaPurpose" AS ENUM ('PRODUCT');

-- CreateTable
CREATE TABLE "catalog"."ProductImage" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "mediaId" TEXT,
    "externalUrl" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isCover" BOOLEAN NOT NULL DEFAULT false,
    "alt" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media"."MediaAsset" (
    "id" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "purpose" "media"."MediaPurpose" NOT NULL DEFAULT 'PRODUCT',
    "bucket" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "checksumSha256" TEXT,
    "status" "media"."MediaStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media"."MediaDerivative" (
    "id" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaDerivative_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductImage_productId_position_idx" ON "catalog"."ProductImage"("productId", "position");

-- CreateIndex
CREATE INDEX "ProductImage_mediaId_idx" ON "catalog"."ProductImage"("mediaId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaAsset_storageKey_key" ON "media"."MediaAsset"("storageKey");

-- CreateIndex
CREATE INDEX "MediaAsset_ownerUserId_purpose_idx" ON "media"."MediaAsset"("ownerUserId", "purpose");

-- CreateIndex
CREATE INDEX "MediaAsset_status_createdAt_idx" ON "media"."MediaAsset"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MediaDerivative_storageKey_key" ON "media"."MediaDerivative"("storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "MediaDerivative_mediaId_kind_key" ON "media"."MediaDerivative"("mediaId", "kind");

-- AddForeignKey
ALTER TABLE "catalog"."ProductImage" ADD CONSTRAINT "ProductImage_productId_fkey" FOREIGN KEY ("productId") REFERENCES "catalog"."Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media"."MediaDerivative" ADD CONSTRAINT "MediaDerivative_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "media"."MediaAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- MVP §9.2: инварианты галереи и файлов держатся в БД, а не только в коде.
-- Строка галереи — либо загруженный файл, либо внешняя ссылка, но не оба и не ни одного.
ALTER TABLE "catalog"."ProductImage"
  ADD CONSTRAINT "ProductImage_target_chk"
    CHECK ((("mediaId" IS NOT NULL)::int + ("externalUrl" IS NOT NULL)::int) = 1),
  ADD CONSTRAINT "ProductImage_position_nonneg_chk" CHECK ("position" >= 0);

-- Обложка может быть только одна на товар (baseline §16.5).
CREATE UNIQUE INDEX "ProductImage_productId_cover_uidx"
  ON "catalog"."ProductImage" ("productId") WHERE "isCover";

ALTER TABLE "media"."MediaAsset"
  ADD CONSTRAINT "MediaAsset_size_positive_chk" CHECK ("sizeBytes" > 0),
  ADD CONSTRAINT "MediaAsset_mime_format_chk" CHECK ("mimeType" ~ '^[a-z]+/[a-z0-9.+-]+$'),
  ADD CONSTRAINT "MediaAsset_dimensions_positive_chk"
    CHECK (("width" IS NULL OR "width" > 0) AND ("height" IS NULL OR "height" > 0));

ALTER TABLE "media"."MediaDerivative"
  ADD CONSTRAINT "MediaDerivative_size_positive_chk" CHECK ("sizeBytes" > 0),
  ADD CONSTRAINT "MediaDerivative_dimensions_positive_chk" CHECK ("width" > 0 AND "height" > 0);

-- Backfill: внешние ссылки существующих товаров становятся строками галереи,
-- чтобы кабинет мастера видел уже сохранённые фото. `Product.imageUrls` остаётся проекцией.
INSERT INTO "catalog"."ProductImage" ("id", "productId", "externalUrl", "position", "isCover", "createdAt")
SELECT gen_random_uuid()::text,
       p."id",
       item.url,
       (item.ord - 1)::int,
       (item.ord = 1),
       now()
FROM "catalog"."Product" p
CROSS JOIN LATERAL unnest(p."imageUrls") WITH ORDINALITY AS item(url, ord);


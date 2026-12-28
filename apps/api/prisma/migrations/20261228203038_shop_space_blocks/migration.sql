-- CreateEnum
CREATE TYPE "shops"."ShopBlockType" AS ENUM ('COVER', 'LOGO', 'STORY', 'PROCESS', 'TEAM', 'WORKSHOP', 'MATERIALS', 'LINKS', 'LOOKBOOK');

-- CreateEnum
CREATE TYPE "shops"."ShopRevisionKind" AS ENUM ('NAME', 'LOGO', 'LEGAL');

-- CreateEnum
CREATE TYPE "shops"."ShopRevisionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "shops"."ShopBlock" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "type" "shops"."ShopBlockType" NOT NULL,
    "position" INTEGER NOT NULL,
    "title" TEXT,
    "body" TEXT,
    "mediaIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "content" JSONB,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopBlock_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shops"."ShopBlockRevision" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "blockId" TEXT,
    "kind" "shops"."ShopRevisionKind" NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "shops"."ShopRevisionStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "reviewedByUserId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopBlockRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShopBlock_shopId_position_idx" ON "shops"."ShopBlock"("shopId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ShopBlock_shopId_type_key" ON "shops"."ShopBlock"("shopId", "type");

-- CreateIndex
CREATE INDEX "ShopBlockRevision_shopId_status_idx" ON "shops"."ShopBlockRevision"("shopId", "status");

-- AddForeignKey
ALTER TABLE "shops"."ShopBlock" ADD CONSTRAINT "ShopBlock_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"."Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shops"."ShopBlockRevision" ADD CONSTRAINT "ShopBlockRevision_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"."Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shops"."ShopBlockRevision" ADD CONSTRAINT "ShopBlockRevision_blockId_fkey" FOREIGN KEY ("blockId") REFERENCES "shops"."ShopBlock"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Инварианты этапа 4.4 (STU-04, STF-10): порядок и размеры блока, статус правки.
ALTER TABLE "shops"."ShopBlock"
    ADD CONSTRAINT "ShopBlock_position_chk" CHECK ("position" >= 0),
    ADD CONSTRAINT "ShopBlock_title_chk" CHECK ("title" IS NULL OR char_length("title") <= 200),
    ADD CONSTRAINT "ShopBlock_body_chk" CHECK ("body" IS NULL OR char_length("body") <= 4000),
    ADD CONSTRAINT "ShopBlock_media_chk" CHECK (cardinality("mediaIds") <= 12);

ALTER TABLE "shops"."ShopBlockRevision"
    ADD CONSTRAINT "ShopBlockRevision_reason_chk" CHECK ("reason" IS NULL OR char_length("reason") <= 1000),
    ADD CONSTRAINT "ShopBlockRevision_reviewed_chk" CHECK (
        ("status" = 'PENDING') = ("reviewedAt" IS NULL)
    );

-- Частичный уникальный индекс: активная (PENDING) правка одного вида у бренда одна.
CREATE UNIQUE INDEX "ShopBlockRevision_pending_uq" ON "shops"."ShopBlockRevision"("shopId", "kind")
    WHERE "status" = 'PENDING';

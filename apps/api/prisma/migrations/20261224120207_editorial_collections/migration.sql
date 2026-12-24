-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "editorial";

-- CreateEnum
CREATE TYPE "editorial"."CollectionStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateTable
CREATE TABLE "editorial"."Collection" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "editorial"."CollectionStatus" NOT NULL DEFAULT 'DRAFT',
    "isSponsored" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMP(3),
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Collection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "editorial"."CollectionItem" (
    "collectionId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "CollectionItem_pkey" PRIMARY KEY ("collectionId","productId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Collection_slug_key" ON "editorial"."Collection"("slug");

-- CreateIndex
CREATE INDEX "Collection_status_position_idx" ON "editorial"."Collection"("status", "position");

-- CreateIndex
CREATE INDEX "CollectionItem_collectionId_position_idx" ON "editorial"."CollectionItem"("collectionId", "position");

-- AddForeignKey
ALTER TABLE "editorial"."CollectionItem" ADD CONSTRAINT "CollectionItem_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "editorial"."Collection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

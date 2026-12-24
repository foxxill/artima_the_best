-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "reviews";

-- CreateEnum
CREATE TYPE "reviews"."ReviewStatus" AS ENUM ('VISIBLE', 'HIDDEN');

-- CreateTable
CREATE TABLE "reviews"."Review" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "text" TEXT,
    "status" "reviews"."ReviewStatus" NOT NULL DEFAULT 'VISIBLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reviews"."ReviewModerationEvent" (
    "id" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "internalReason" TEXT,
    "publicMessage" TEXT,
    "actorUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReviewModerationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Review_productId_status_createdAt_idx" ON "reviews"."Review"("productId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Review_authorUserId_productId_key" ON "reviews"."Review"("authorUserId", "productId");

-- CreateIndex
CREATE INDEX "ReviewModerationEvent_reviewId_createdAt_idx" ON "reviews"."ReviewModerationEvent"("reviewId", "createdAt");

-- AddForeignKey
ALTER TABLE "reviews"."ReviewModerationEvent" ADD CONSTRAINT "ReviewModerationEvent_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "reviews"."Review"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Manual check (этап 9 «Демо v1»): оценка отзыва только от 1 до 5.
ALTER TABLE "reviews"."Review" ADD CONSTRAINT "Review_rating_chk" CHECK ("rating" BETWEEN 1 AND 5);

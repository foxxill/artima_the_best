-- CreateEnum
CREATE TYPE "ai"."ImageReferenceStatus" AS ENUM ('PENDING', 'READY', 'REJECTED', 'DELETED');

-- AlterEnum
ALTER TYPE "media"."MediaPurpose" ADD VALUE 'SEARCH_REFERENCE';

-- CreateTable
CREATE TABLE "ai"."ImageReference" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "guestSessionId" TEXT,
    "mediaId" TEXT NOT NULL,
    "model" TEXT NOT NULL DEFAULT '',
    "embedding" vector(1024),
    "features" JSONB NOT NULL DEFAULT '[]',
    "status" "ai"."ImageReferenceStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImageReference_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ImageReference_userId_idx" ON "ai"."ImageReference"("userId");

-- CreateIndex
CREATE INDEX "ImageReference_guestSessionId_idx" ON "ai"."ImageReference"("guestSessionId");

-- CreateIndex
CREATE INDEX "ImageReference_expiresAt_idx" ON "ai"."ImageReference"("expiresAt");

-- Инварианты (этап 5.2): у референса ровно один владелец — пользователь или сессия
-- гостя; срок хранения всегда позже создания (TTL, `D-15`).
ALTER TABLE "ai"."ImageReference"
  ADD CONSTRAINT "ImageReference_owner_chk"
  CHECK (("userId" IS NOT NULL) <> ("guestSessionId" IS NOT NULL));
ALTER TABLE "ai"."ImageReference"
  ADD CONSTRAINT "ImageReference_expires_chk" CHECK ("expiresAt" > "createdAt");

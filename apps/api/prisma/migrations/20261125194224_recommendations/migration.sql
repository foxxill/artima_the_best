-- CreateEnum
CREATE TYPE "search"."InteractionKind" AS ENUM ('VIEW', 'CART', 'ORDER');

-- CreateTable
CREATE TABLE "search"."UserInteraction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "kind" "search"."InteractionKind" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserInteraction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "UserInteraction_userId_createdAt_idx" ON "search"."UserInteraction"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "UserInteraction_productId_kind_createdAt_idx" ON "search"."UserInteraction"("productId", "kind", "createdAt");

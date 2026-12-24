-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "shops"."ShopStatus" ADD VALUE 'PENDING_REVIEW';
ALTER TYPE "shops"."ShopStatus" ADD VALUE 'CHANGES_REQUESTED';
ALTER TYPE "shops"."ShopStatus" ADD VALUE 'REJECTED';

-- AlterTable
ALTER TABLE "shops"."Shop" ADD COLUMN     "returnPolicy" TEXT,
ALTER COLUMN "status" SET DEFAULT 'DRAFT';

-- CreateTable
CREATE TABLE "shops"."BrandApplication" (
    "shopId" TEXT NOT NULL,
    "legalName" TEXT NOT NULL,
    "inn" TEXT NOT NULL,
    "contactPerson" TEXT NOT NULL,
    "contactEmail" TEXT NOT NULL,
    "portfolioUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "productionDescription" TEXT NOT NULL,
    "rightsConfirmedAt" TIMESTAMP(3) NOT NULL,
    "reviewMessage" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrandApplication_pkey" PRIMARY KEY ("shopId")
);

-- CreateTable
CREATE TABLE "shops"."ShopModerationEvent" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "fromStatus" "shops"."ShopStatus" NOT NULL,
    "toStatus" "shops"."ShopStatus" NOT NULL,
    "action" TEXT NOT NULL,
    "internalReason" TEXT,
    "publicMessage" TEXT,
    "actorUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopModerationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShopModerationEvent_shopId_createdAt_idx" ON "shops"."ShopModerationEvent"("shopId", "createdAt");

-- AddForeignKey
ALTER TABLE "shops"."BrandApplication" ADD CONSTRAINT "BrandApplication_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"."Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shops"."ShopModerationEvent" ADD CONSTRAINT "ShopModerationEvent_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"."Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

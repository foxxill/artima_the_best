-- AlterTable
ALTER TABLE "catalog"."Product" ADD COLUMN     "moderationHiddenAt" TIMESTAMP(3),
ADD COLUMN     "moderationNote" TEXT;

-- CreateTable
CREATE TABLE "catalog"."ProductModerationEvent" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "internalReason" TEXT,
    "publicMessage" TEXT,
    "actorUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductModerationEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductModerationEvent_productId_createdAt_idx" ON "catalog"."ProductModerationEvent"("productId", "createdAt");

-- AddForeignKey
ALTER TABLE "catalog"."ProductModerationEvent" ADD CONSTRAINT "ProductModerationEvent_productId_fkey" FOREIGN KEY ("productId") REFERENCES "catalog"."Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

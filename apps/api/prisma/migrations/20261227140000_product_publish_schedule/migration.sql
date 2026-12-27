-- AlterTable
ALTER TABLE "catalog"."Product" ADD COLUMN "scheduledPublishAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Product_status_scheduledPublishAt_idx" ON "catalog"."Product"("status", "scheduledPublishAt");

-- AlterTable
ALTER TABLE "search"."ProductSearchDoc" ADD COLUMN     "attributes" JSONB NOT NULL DEFAULT '{}';

-- CreateIndex
CREATE INDEX "ProductSearchDoc_attributes_idx" ON "search"."ProductSearchDoc" USING GIN ("attributes");

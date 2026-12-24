-- AlterTable
ALTER TABLE "shops"."Shop" ADD COLUMN     "coverMediaId" TEXT,
ADD COLUMN     "coverUrl" TEXT,
ADD COLUMN     "logoMediaId" TEXT,
ADD COLUMN     "productionInfo" TEXT,
ADD COLUMN     "productionTerms" TEXT,
ADD COLUMN     "socialLinks" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "specialization" TEXT,
ADD COLUMN     "story" TEXT,
ADD COLUMN     "websiteUrl" TEXT;

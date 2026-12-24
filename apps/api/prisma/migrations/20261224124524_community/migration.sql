-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "community";

-- CreateTable
CREATE TABLE "community"."Favorite" (
    "userId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Favorite_pkey" PRIMARY KEY ("userId","productId")
);

-- CreateTable
CREATE TABLE "community"."BrandFollow" (
    "userId" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrandFollow_pkey" PRIMARY KEY ("userId","shopId")
);

-- CreateIndex
CREATE INDEX "Favorite_userId_createdAt_idx" ON "community"."Favorite"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "BrandFollow_userId_createdAt_idx" ON "community"."BrandFollow"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "BrandFollow_shopId_idx" ON "community"."BrandFollow"("shopId");

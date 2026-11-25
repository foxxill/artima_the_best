-- CreateEnum
CREATE TYPE "catalog"."ProductStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "catalog"."ReservationStatus" AS ENUM ('ACTIVE', 'COMMITTED', 'RELEASED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "catalog"."StockMovementReason" AS ENUM ('ORDER_PAID', 'ORDER_CANCELLED', 'MANUAL_ADJUSTMENT');

-- CreateTable
CREATE TABLE "catalog"."Category" (
    "id" TEXT NOT NULL,
    "parentId" TEXT,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "depth" INTEGER NOT NULL DEFAULT 0,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog"."Product" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "materials" TEXT[],
    "tags" TEXT[],
    "imageUrls" TEXT[],
    "status" "catalog"."ProductStatus" NOT NULL DEFAULT 'DRAFT',
    "isHidden" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMP(3),
    "priceFromMinor" INTEGER NOT NULL,
    "leadTimeDays" INTEGER,
    "salesCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog"."ProductVariant" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "priceMinor" INTEGER NOT NULL,
    "stockQty" INTEGER,
    "reservedQty" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "leadTimeDays" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog"."StockReservation" (
    "id" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "orderItemId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "status" "catalog"."ReservationStatus" NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "committedAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),

    CONSTRAINT "StockReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog"."StockMovement" (
    "id" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" "catalog"."StockMovementReason" NOT NULL,
    "orderId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Category_slug_key" ON "catalog"."Category"("slug");

-- CreateIndex
CREATE INDEX "Category_parentId_position_idx" ON "catalog"."Category"("parentId", "position");

-- CreateIndex
CREATE INDEX "Product_categoryId_status_publishedAt_idx" ON "catalog"."Product"("categoryId", "status", "publishedAt");

-- CreateIndex
CREATE INDEX "Product_shopId_status_idx" ON "catalog"."Product"("shopId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Product_shopId_slug_key" ON "catalog"."Product"("shopId", "slug");

-- CreateIndex
CREATE INDEX "ProductVariant_productId_isActive_idx" ON "catalog"."ProductVariant"("productId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_productId_title_key" ON "catalog"."ProductVariant"("productId", "title");

-- CreateIndex
CREATE INDEX "StockReservation_variantId_status_idx" ON "catalog"."StockReservation"("variantId", "status");

-- CreateIndex
CREATE INDEX "StockReservation_orderId_idx" ON "catalog"."StockReservation"("orderId");

-- CreateIndex
CREATE INDEX "StockReservation_status_expiresAt_idx" ON "catalog"."StockReservation"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "StockMovement_variantId_createdAt_idx" ON "catalog"."StockMovement"("variantId", "createdAt");

-- AddForeignKey
ALTER TABLE "catalog"."Category" ADD CONSTRAINT "Category_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "catalog"."Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."Product" ADD CONSTRAINT "Product_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "catalog"."Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."ProductVariant" ADD CONSTRAINT "ProductVariant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "catalog"."Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."StockReservation" ADD CONSTRAINT "StockReservation_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "catalog"."ProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."StockMovement" ADD CONSTRAINT "StockMovement_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "catalog"."ProductVariant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- MVP §9.2: инварианты каталога. Остатки и деньги защищаются в БД, а не только в коде.
ALTER TABLE "catalog"."Product"
  ADD CONSTRAINT "Product_priceFromMinor_positive_chk" CHECK ("priceFromMinor" > 0),
  ADD CONSTRAINT "Product_leadTimeDays_range_chk"
    CHECK ("leadTimeDays" IS NULL OR "leadTimeDays" BETWEEN 0 AND 60),
  ADD CONSTRAINT "Product_slug_format_chk" CHECK ("slug" ~ '^[a-z0-9-]{3,120}$');

ALTER TABLE "catalog"."ProductVariant"
  ADD CONSTRAINT "ProductVariant_priceMinor_positive_chk" CHECK ("priceMinor" > 0),
  ADD CONSTRAINT "ProductVariant_stockQty_nonneg_chk"     CHECK ("stockQty" IS NULL OR "stockQty" >= 0),
  ADD CONSTRAINT "ProductVariant_reservedQty_range_chk"
    CHECK ("reservedQty" >= 0 AND ("stockQty" IS NULL OR "reservedQty" <= "stockQty")),
  ADD CONSTRAINT "ProductVariant_mto_no_reserve_chk"      CHECK ("stockQty" IS NOT NULL OR "reservedQty" = 0),
  ADD CONSTRAINT "ProductVariant_version_positive_chk"    CHECK ("version" > 0);

CREATE UNIQUE INDEX "ProductVariant_productId_default_uidx"
  ON "catalog"."ProductVariant" ("productId") WHERE "isDefault";


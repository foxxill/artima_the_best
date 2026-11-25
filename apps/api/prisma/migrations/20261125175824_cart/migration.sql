-- CreateTable
CREATE TABLE "cart"."Cart" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'RUB',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cart"."CartItem" (
    "id" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "titleSnapshot" TEXT NOT NULL,
    "variantTitleSnapshot" TEXT NOT NULL,
    "priceMinorSnapshot" INTEGER NOT NULL,
    "coverUrlSnapshot" TEXT,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CartItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Cart_userId_key" ON "cart"."Cart"("userId");

-- CreateIndex
CREATE INDEX "CartItem_shopId_idx" ON "cart"."CartItem"("shopId");

-- CreateIndex
CREATE UNIQUE INDEX "CartItem_cartId_variantId_key" ON "cart"."CartItem"("cartId", "variantId");

-- AddForeignKey
ALTER TABLE "cart"."CartItem" ADD CONSTRAINT "CartItem_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "cart"."Cart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ограничения MVP §9.2: Prisma их не выражает, поэтому они живут в миграции.
ALTER TABLE "cart"."CartItem"
  ADD CONSTRAINT "CartItem_qty_range_chk"      CHECK ("qty" BETWEEN 1 AND 10),
  ADD CONSTRAINT "CartItem_price_positive_chk" CHECK ("priceMinorSnapshot" > 0);

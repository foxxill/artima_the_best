-- AlterTable
ALTER TABLE "cart"."CartItem" ADD COLUMN     "personalization" JSONB,
ADD COLUMN     "priceMinorAdded" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "cart"."GuestCart" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'RUB',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuestCart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cart"."GuestCartItem" (
    "id" TEXT NOT NULL,
    "guestCartId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,
    "titleSnapshot" TEXT NOT NULL,
    "variantTitleSnapshot" TEXT NOT NULL,
    "priceMinorSnapshot" INTEGER NOT NULL,
    "priceMinorAdded" INTEGER NOT NULL DEFAULT 0,
    "coverUrlSnapshot" TEXT,
    "personalization" JSONB,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuestCartItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GuestCart_tokenHash_key" ON "cart"."GuestCart"("tokenHash");

-- CreateIndex
CREATE INDEX "GuestCart_expiresAt_idx" ON "cart"."GuestCart"("expiresAt");

-- CreateIndex
CREATE INDEX "GuestCartItem_shopId_idx" ON "cart"."GuestCartItem"("shopId");

-- CreateIndex
CREATE UNIQUE INDEX "GuestCartItem_guestCartId_variantId_key" ON "cart"."GuestCartItem"("guestCartId", "variantId");

-- AddForeignKey
ALTER TABLE "cart"."GuestCartItem" ADD CONSTRAINT "GuestCartItem_guestCartId_fkey" FOREIGN KEY ("guestCartId") REFERENCES "cart"."GuestCart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Бэкфилл (этап 6.1): у существующих позиций цена добавления равна снимку —
-- изменение цены начнёт показываться только после следующей валидации.
UPDATE "cart"."CartItem" SET "priceMinorAdded" = "priceMinorSnapshot";

-- Инварианты (этап 6.1): количество 1–10, цены положительные, токен гостевой
-- корзины не пустой, срок жизни позже создания.
ALTER TABLE "cart"."CartItem"
  ADD CONSTRAINT "CartItem_price_added_chk" CHECK ("priceMinorAdded" > 0);
ALTER TABLE "cart"."GuestCart"
  ADD CONSTRAINT "GuestCart_token_hash_chk" CHECK ("tokenHash" <> ''),
  ADD CONSTRAINT "GuestCart_expires_chk" CHECK ("expiresAt" > "createdAt");
ALTER TABLE "cart"."GuestCartItem"
  ADD CONSTRAINT "GuestCartItem_qty_range_chk" CHECK ("qty" BETWEEN 1 AND 10),
  ADD CONSTRAINT "GuestCartItem_price_positive_chk" CHECK ("priceMinorSnapshot" > 0),
  ADD CONSTRAINT "GuestCartItem_price_added_chk" CHECK ("priceMinorAdded" > 0);

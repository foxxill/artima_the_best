-- CreateEnum
CREATE TYPE "orders"."OrderStatus" AS ENUM ('PENDING_PAYMENT', 'PAID', 'SHIPPED', 'COMPLETED', 'CANCELLED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "orders"."CheckoutStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "orders"."ActorType" AS ENUM ('BUYER', 'SELLER', 'ADMIN', 'SYSTEM');

-- CreateEnum
CREATE TYPE "payments"."PaymentDealStatus" AS ENUM ('ACTIVE', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "payments"."PaymentStatus" AS ENUM ('CREATED', 'REQUIRES_ACTION', 'SUCCEEDED', 'FAILED', 'CANCELLED');

-- AlterTable
ALTER TABLE "shops"."Shop" ADD COLUMN     "contactPhone" TEXT,
ADD COLUMN     "pickupAddress" TEXT;

-- CreateTable
CREATE TABLE "orders"."Checkout" (
    "id" TEXT NOT NULL,
    "buyerUserId" TEXT NOT NULL,
    "idempotencyRecordId" TEXT NOT NULL,
    "totalMinor" INTEGER NOT NULL,
    "status" "orders"."CheckoutStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Checkout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders"."Order" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "checkoutId" TEXT NOT NULL,
    "buyerUserId" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "status" "orders"."OrderStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "currency" TEXT NOT NULL DEFAULT 'RUB',
    "itemsTotalMinor" INTEGER NOT NULL,
    "shippingCostMinor" INTEGER NOT NULL,
    "totalMinor" INTEGER NOT NULL,
    "commissionRateBps" INTEGER NOT NULL,
    "platformFeeMinor" INTEGER NOT NULL,
    "sellerPayoutMinor" INTEGER NOT NULL,
    "shippingMethodId" TEXT,
    "shippingMethodName" TEXT NOT NULL,
    "isPickupSnapshot" BOOLEAN NOT NULL DEFAULT false,
    "shippingAddress" JSONB,
    "shippingNotes" TEXT,
    "buyerContacts" JSONB,
    "sellerContacts" JSONB,
    "carrierName" TEXT,
    "trackingNumber" TEXT,
    "paidAt" TIMESTAMP(3),
    "shippedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "refundedAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders"."OrderItem" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "titleSnapshot" TEXT NOT NULL,
    "variantTitleSnapshot" TEXT NOT NULL,
    "variantAttributes" JSONB NOT NULL,
    "skuSnapshot" TEXT,
    "coverUrlSnapshot" TEXT,
    "unitPriceMinor" INTEGER NOT NULL,
    "qty" INTEGER NOT NULL,
    "lineTotalMinor" INTEGER NOT NULL,
    "leadTimeDays" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders"."OrderStatusHistory" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "fromStatus" "orders"."OrderStatus",
    "toStatus" "orders"."OrderStatus" NOT NULL,
    "actorType" "orders"."ActorType" NOT NULL,
    "actorId" TEXT,
    "reason" TEXT,
    "meta" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments"."PaymentDeal" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerDealId" TEXT,
    "amountMinor" INTEGER NOT NULL,
    "feeMinor" INTEGER NOT NULL,
    "status" "payments"."PaymentDealStatus" NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentDeal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments"."Payment" (
    "id" TEXT NOT NULL,
    "dealId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerPaymentId" TEXT,
    "amountMinor" INTEGER NOT NULL,
    "platformFeeMinor" INTEGER NOT NULL,
    "sellerPayoutMinor" INTEGER NOT NULL,
    "status" "payments"."PaymentStatus" NOT NULL DEFAULT 'CREATED',
    "confirmationUrl" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform"."IdempotencyRecord" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "response" JSONB NOT NULL,
    "statusCode" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Checkout_idempotencyRecordId_key" ON "orders"."Checkout"("idempotencyRecordId");

-- CreateIndex
CREATE INDEX "Checkout_buyerUserId_createdAt_idx" ON "orders"."Checkout"("buyerUserId", "createdAt");

-- CreateIndex
CREATE INDEX "Checkout_status_expiresAt_idx" ON "orders"."Checkout"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Order_number_key" ON "orders"."Order"("number");

-- CreateIndex
CREATE INDEX "Order_buyerUserId_status_createdAt_idx" ON "orders"."Order"("buyerUserId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Order_shopId_status_createdAt_idx" ON "orders"."Order"("shopId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Order_status_createdAt_idx" ON "orders"."Order"("status", "createdAt");

-- CreateIndex
CREATE INDEX "OrderItem_orderId_idx" ON "orders"."OrderItem"("orderId");

-- CreateIndex
CREATE INDEX "OrderItem_productId_idx" ON "orders"."OrderItem"("productId");

-- CreateIndex
CREATE INDEX "OrderStatusHistory_orderId_createdAt_id_idx" ON "orders"."OrderStatusHistory"("orderId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentDeal_orderId_key" ON "payments"."PaymentDeal"("orderId");

-- CreateIndex
CREATE INDEX "PaymentDeal_status_expiresAt_idx" ON "payments"."PaymentDeal"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_providerPaymentId_key" ON "payments"."Payment"("providerPaymentId");

-- CreateIndex
CREATE INDEX "Payment_orderId_idx" ON "payments"."Payment"("orderId");

-- CreateIndex
CREATE INDEX "Payment_status_createdAt_idx" ON "payments"."Payment"("status", "createdAt");

-- CreateIndex
CREATE INDEX "IdempotencyRecord_expiresAt_idx" ON "platform"."IdempotencyRecord"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "IdempotencyRecord_scope_key_key" ON "platform"."IdempotencyRecord"("scope", "key");

-- AddForeignKey
ALTER TABLE "orders"."Order" ADD CONSTRAINT "Order_checkoutId_fkey" FOREIGN KEY ("checkoutId") REFERENCES "orders"."Checkout"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders"."OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"."Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders"."OrderStatusHistory" ADD CONSTRAINT "OrderStatusHistory_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "orders"."Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments"."Payment" ADD CONSTRAINT "Payment_dealId_fkey" FOREIGN KEY ("dealId") REFERENCES "payments"."PaymentDeal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Номер заказа: последовательность уже создана в init; формат HM-YYYY-NNNNNN собирает API.

-- Ограничения MVP §9.2: Prisma их не выражает, поэтому они живут в миграции.
ALTER TABLE "orders"."Order"
  ADD CONSTRAINT "Order_amounts_nonneg_chk"
    CHECK ("itemsTotalMinor" >= 0 AND "shippingCostMinor" >= 0
           AND "platformFeeMinor" >= 0 AND "sellerPayoutMinor" >= 0),
  ADD CONSTRAINT "Order_total_sum_chk"
    CHECK ("totalMinor" = "itemsTotalMinor" + "shippingCostMinor"),
  ADD CONSTRAINT "Order_payout_split_chk"
    CHECK ("platformFeeMinor" + "sellerPayoutMinor" = "totalMinor"),
  ADD CONSTRAINT "Order_commissionRateBps_range_chk"
    CHECK ("commissionRateBps" BETWEEN 0 AND 10000),
  ADD CONSTRAINT "Order_tracking_when_shipped_chk"
    CHECK ("status" <> 'SHIPPED' OR "trackingNumber" IS NOT NULL OR "isPickupSnapshot"),
  ADD CONSTRAINT "Order_pickup_no_address_chk"
    CHECK (NOT "isPickupSnapshot" OR "shippingAddress" IS NULL);

ALTER TABLE "orders"."OrderItem"
  ADD CONSTRAINT "OrderItem_qty_range_chk"           CHECK ("qty" BETWEEN 1 AND 10),
  ADD CONSTRAINT "OrderItem_unitPrice_positive_chk"  CHECK ("unitPriceMinor" > 0),
  ADD CONSTRAINT "OrderItem_lineTotal_chk"
    CHECK ("lineTotalMinor"::bigint = "unitPriceMinor"::bigint * "qty"::bigint);

ALTER TABLE "payments"."PaymentDeal"
  ADD CONSTRAINT "PaymentDeal_amount_positive_chk" CHECK ("amountMinor" > 0),
  ADD CONSTRAINT "PaymentDeal_fee_range_chk"       CHECK ("feeMinor" >= 0 AND "feeMinor" < "amountMinor");

ALTER TABLE "payments"."Payment"
  ADD CONSTRAINT "Payment_amount_positive_chk" CHECK ("amountMinor" > 0),
  ADD CONSTRAINT "Payment_split_chk"
    CHECK ("platformFeeMinor" + "sellerPayoutMinor" = "amountMinor");

-- Комиссия меняется без релиза; конфиг остаётся fallback-ом.
INSERT INTO "platform"."PlatformSetting" ("key", "value", "updatedAt")
VALUES ('commission_rate_bps', '1000'::jsonb, now())
ON CONFLICT ("key") DO NOTHING;

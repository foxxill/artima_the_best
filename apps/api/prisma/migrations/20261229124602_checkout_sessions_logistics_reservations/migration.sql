-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "logistics";

-- CreateEnum
CREATE TYPE "catalog"."ReservationKind" AS ENUM ('SOFT', 'EXCLUSIVE');

-- CreateEnum
CREATE TYPE "logistics"."ShippingTariffKind" AS ENUM ('FIX', 'PER_ITEM', 'WEIGHT', 'FREE_FROM');

-- CreateEnum
CREATE TYPE "logistics"."ShippingMethodKind" AS ENUM ('COURIER', 'POST', 'PICKUP');

-- CreateEnum
CREATE TYPE "orders"."CheckoutStep" AS ENUM ('CONTACT', 'SHIPPING', 'PAYMENT', 'REVIEW');

-- CreateEnum
CREATE TYPE "orders"."CheckoutSessionStatus" AS ENUM ('OPEN', 'COMPLETED', 'CANCELLED', 'EXPIRED');

-- AlterTable
ALTER TABLE "catalog"."StockReservation" ADD COLUMN     "checkoutSessionId" TEXT,
ADD COLUMN     "kind" "catalog"."ReservationKind" NOT NULL DEFAULT 'SOFT';

-- CreateTable
CREATE TABLE "logistics"."ShippingProfile" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "handlingDays" INTEGER NOT NULL DEFAULT 1,
    "freeFromMinor" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShippingProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "logistics"."ShippingMethod" (
    "id" TEXT NOT NULL,
    "profileId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "logistics"."ShippingMethodKind" NOT NULL DEFAULT 'COURIER',
    "tariffKind" "logistics"."ShippingTariffKind" NOT NULL DEFAULT 'FIX',
    "tariffMinor" INTEGER NOT NULL DEFAULT 0,
    "freeFromMinor" INTEGER,
    "minDays" INTEGER NOT NULL DEFAULT 0,
    "maxDays" INTEGER NOT NULL DEFAULT 0,
    "zones" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShippingMethod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "logistics"."TaxRule" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rateBps" INTEGER NOT NULL,
    "isIncluded" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TaxRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders"."CheckoutSession" (
    "id" TEXT NOT NULL,
    "buyerUserId" TEXT NOT NULL,
    "status" "orders"."CheckoutSessionStatus" NOT NULL DEFAULT 'OPEN',
    "step" "orders"."CheckoutStep" NOT NULL DEFAULT 'CONTACT',
    "contactName" TEXT,
    "contactPhone" TEXT,
    "notes" TEXT,
    "address" JSONB,
    "shipping" JSONB NOT NULL DEFAULT '[]',
    "paymentMethod" TEXT,
    "totals" JSONB,
    "consents" JSONB NOT NULL DEFAULT '{}',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CheckoutSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShippingProfile_shopId_key" ON "logistics"."ShippingProfile"("shopId");

-- CreateIndex
CREATE INDEX "ShippingMethod_profileId_position_idx" ON "logistics"."ShippingMethod"("profileId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "ShippingMethod_profileId_code_key" ON "logistics"."ShippingMethod"("profileId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "TaxRule_code_key" ON "logistics"."TaxRule"("code");

-- CreateIndex
CREATE INDEX "CheckoutSession_buyerUserId_status_idx" ON "orders"."CheckoutSession"("buyerUserId", "status");

-- CreateIndex
CREATE INDEX "CheckoutSession_status_expiresAt_idx" ON "orders"."CheckoutSession"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "StockReservation_checkoutSessionId_idx" ON "catalog"."StockReservation"("checkoutSessionId");

-- AddForeignKey
ALTER TABLE "logistics"."ShippingMethod" ADD CONSTRAINT "ShippingMethod_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "logistics"."ShippingProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Инварианты денег и сроков (этап 6.2): отрицательных тарифов и сроков не бывает.
ALTER TABLE "logistics"."ShippingProfile"
  ADD CONSTRAINT "ShippingProfile_handling_chk" CHECK ("handlingDays" >= 0),
  ADD CONSTRAINT "ShippingProfile_free_from_chk" CHECK ("freeFromMinor" IS NULL OR "freeFromMinor" >= 0);

ALTER TABLE "logistics"."ShippingMethod"
  ADD CONSTRAINT "ShippingMethod_tariff_chk" CHECK ("tariffMinor" >= 0),
  ADD CONSTRAINT "ShippingMethod_days_chk" CHECK ("minDays" >= 0 AND "maxDays" >= "minDays"),
  ADD CONSTRAINT "ShippingMethod_free_from_chk" CHECK ("freeFromMinor" IS NULL OR "freeFromMinor" >= 0);

ALTER TABLE "logistics"."TaxRule"
  ADD CONSTRAINT "TaxRule_rate_chk" CHECK ("rateBps" >= 0 AND "rateBps" <= 10000);

ALTER TABLE "orders"."CheckoutSession"
  ADD CONSTRAINT "CheckoutSession_expires_chk" CHECK ("expiresAt" > "createdAt");

-- Не более одной активной эксклюзивной брони на вариант (этап 6.3, `CRT-04`):
-- единственный экземпляр не может одновременно оформлять два покупателя.
CREATE UNIQUE INDEX "StockReservation_exclusive_active_key"
  ON "catalog"."StockReservation" ("variantId")
  WHERE "kind" = 'EXCLUSIVE' AND "status" = 'ACTIVE';

-- Ставка НДС по умолчанию (`D-01`, заглушка `ST-04`): 20 % включён в цену.
INSERT INTO "logistics"."TaxRule" ("id", "code", "name", "rateBps", "isIncluded", "isActive", "createdAt", "updatedAt")
VALUES ('taxrule_vat_20', 'VAT_20', 'НДС 20 %', 2000, true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

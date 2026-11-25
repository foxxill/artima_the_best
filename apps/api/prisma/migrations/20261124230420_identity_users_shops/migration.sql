-- CreateEnum
CREATE TYPE "identity"."AccountStatus" AS ENUM ('ACTIVE', 'BLOCKED', 'DELETED');

-- CreateEnum
CREATE TYPE "identity"."Role" AS ENUM ('BUYER', 'SELLER', 'ADMIN');

-- CreateEnum
CREATE TYPE "shops"."ShopStatus" AS ENUM ('DRAFT', 'ACTIVE', 'SUSPENDED', 'CLOSED');

-- CreateTable
CREATE TABLE "identity"."Account" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "status" "identity"."AccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "identity"."AccountRole" (
    "accountId" TEXT NOT NULL,
    "role" "identity"."Role" NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccountRole_pkey" PRIMARY KEY ("accountId","role")
);

-- CreateTable
CREATE TABLE "shops"."Shop" (
    "id" TEXT NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "city" TEXT,
    "logoUrl" TEXT,
    "status" "shops"."ShopStatus" NOT NULL DEFAULT 'ACTIVE',
    "isHidden" BOOLEAN NOT NULL DEFAULT false,
    "shippingPriceMinor" INTEGER NOT NULL DEFAULT 0,
    "pickupAvailable" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Shop_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users"."Profile" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "displayName" TEXT,
    "phone" TEXT,
    "avatarUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Profile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Account_email_key" ON "identity"."Account"("email");

-- CreateIndex
CREATE INDEX "Account_status_idx" ON "identity"."Account"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Shop_ownerUserId_key" ON "shops"."Shop"("ownerUserId");

-- CreateIndex
CREATE UNIQUE INDEX "Shop_slug_key" ON "shops"."Shop"("slug");

-- CreateIndex
CREATE INDEX "Shop_status_isHidden_idx" ON "shops"."Shop"("status", "isHidden");

-- CreateIndex
CREATE UNIQUE INDEX "Profile_accountId_key" ON "users"."Profile"("accountId");

-- AddForeignKey
ALTER TABLE "identity"."AccountRole" ADD CONSTRAINT "AccountRole_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "identity"."Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- MVP §9.2: инварианты, которые нельзя держать только в приложении.
-- Email нормализуется (trim + lowercase) до записи: CHECK проверяет результат, а не сырой ввод.
ALTER TABLE "identity"."Account"
  ADD CONSTRAINT "Account_email_format_chk"
    CHECK ("email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$');

ALTER TABLE "shops"."Shop"
  ADD CONSTRAINT "Shop_slug_format_chk" CHECK ("slug" ~ '^[a-z0-9-]{3,60}$'),
  ADD CONSTRAINT "Shop_shippingPrice_nonneg_chk" CHECK ("shippingPriceMinor" >= 0);


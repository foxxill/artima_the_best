-- CreateTable
CREATE TABLE "users"."Address" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "recipientName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "street" TEXT NOT NULL,
    "building" TEXT,
    "apartment" TEXT,
    "postalCode" TEXT,
    "comment" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Address_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Address_accountId_idx" ON "users"."Address"("accountId");

-- Manual (этап 2 «Кабинеты v1»): один основной адрес на аккаунт.
CREATE UNIQUE INDEX "Address_default_per_account_uq" ON "users"."Address"("accountId") WHERE "isDefault";

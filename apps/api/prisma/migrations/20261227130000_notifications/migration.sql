-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "notifications";

-- CreateTable
CREATE TABLE "notifications"."NotificationSetting" (
    "userId" TEXT NOT NULL,
    "newProduct" BOOLEAN NOT NULL DEFAULT true,
    "orderStatus" BOOLEAN NOT NULL DEFAULT true,
    "backInStock" BOOLEAN NOT NULL DEFAULT true,
    "newOrder" BOOLEAN NOT NULL DEFAULT true,
    "lastSeenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationSetting_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex (этап 4 «Кабинеты v1»): выборка восстановлений остатка за окно ленты.
CREATE INDEX "StockMovement_createdAt_idx" ON "catalog"."StockMovement"("createdAt");

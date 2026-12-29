-- CreateEnum
CREATE TYPE "payments"."PaymentSplitStatus" AS ENUM ('AUTHORIZED', 'CAPTURED', 'CANCELLED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "payments"."PaymentCaptureMode" AS ENUM ('ON_ACCEPT', 'IMMEDIATE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "payments"."PaymentStatus" ADD VALUE 'AUTHORIZED';
ALTER TYPE "payments"."PaymentStatus" ADD VALUE 'CAPTURED';
ALTER TYPE "payments"."PaymentStatus" ADD VALUE 'PARTIALLY_REFUNDED';
ALTER TYPE "payments"."PaymentStatus" ADD VALUE 'REFUNDED';

-- AlterTable
ALTER TABLE "orders"."Checkout" ADD COLUMN     "buyerEmail" TEXT,
ALTER COLUMN "buyerUserId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "orders"."Order" ADD COLUMN     "buyerEmailSnapshot" TEXT,
ALTER COLUMN "buyerUserId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "orders"."GuestOrderAccess" (
    "id" TEXT NOT NULL,
    "checkoutId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuestOrderAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments"."PaymentEvent" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerEventId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "paymentId" TEXT,
    "orderId" TEXT,
    "payload" JSONB NOT NULL,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments"."PaymentSplit" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "platformFeeMinor" INTEGER NOT NULL,
    "sellerPayoutMinor" INTEGER NOT NULL,
    "status" "payments"."PaymentSplitStatus" NOT NULL DEFAULT 'AUTHORIZED',
    "captureMode" "payments"."PaymentCaptureMode" NOT NULL DEFAULT 'ON_ACCEPT',
    "capturedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentSplit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments"."PayoutAccount" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'fake',
    "requisites" JSONB NOT NULL,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayoutAccount_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GuestOrderAccess_tokenHash_key" ON "orders"."GuestOrderAccess"("tokenHash");

-- CreateIndex
CREATE INDEX "GuestOrderAccess_checkoutId_idx" ON "orders"."GuestOrderAccess"("checkoutId");

-- CreateIndex
CREATE INDEX "GuestOrderAccess_email_idx" ON "orders"."GuestOrderAccess"("email");

-- CreateIndex
CREATE INDEX "GuestOrderAccess_expiresAt_idx" ON "orders"."GuestOrderAccess"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentEvent_providerEventId_key" ON "payments"."PaymentEvent"("providerEventId");

-- CreateIndex
CREATE INDEX "PaymentEvent_provider_type_idx" ON "payments"."PaymentEvent"("provider", "type");

-- CreateIndex
CREATE INDEX "PaymentEvent_orderId_idx" ON "payments"."PaymentEvent"("orderId");

-- CreateIndex
CREATE INDEX "PaymentSplit_orderId_idx" ON "payments"."PaymentSplit"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentSplit_paymentId_orderId_key" ON "payments"."PaymentSplit"("paymentId", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "PayoutAccount_shopId_key" ON "payments"."PayoutAccount"("shopId");

-- AddForeignKey
ALTER TABLE "payments"."PaymentEvent" ADD CONSTRAINT "PaymentEvent_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"."Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments"."PaymentSplit" ADD CONSTRAINT "PaymentSplit_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "payments"."Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Инварианты денег и статусов (этап 6.4): доля платежа — целые копейки, сумма равна
-- комиссии платформы плюс выплате бренду; списанная доля имеет дату списания.
ALTER TABLE "payments"."PaymentSplit"
    ADD CONSTRAINT "PaymentSplit_amount_check"
        CHECK ("amountMinor" > 0 AND "platformFeeMinor" >= 0 AND "sellerPayoutMinor" >= 0
               AND "amountMinor" = "platformFeeMinor" + "sellerPayoutMinor"),
    ADD CONSTRAINT "PaymentSplit_captured_check"
        CHECK ("status" <> 'CAPTURED' OR "capturedAt" IS NOT NULL),
    ADD CONSTRAINT "PaymentSplit_cancelled_check"
        CHECK ("status" <> 'CANCELLED' OR "cancelledAt" IS NOT NULL);

-- Событие вебхука обязано иметь непустые идентификатор и тип.
ALTER TABLE "payments"."PaymentEvent"
    ADD CONSTRAINT "PaymentEvent_identity_check"
        CHECK (length("providerEventId") > 0 AND length("type") > 0 AND length("provider") > 0);

-- Реквизиты выплат — объект JSON, ссылка на бренд непустая.
ALTER TABLE "payments"."PayoutAccount"
    ADD CONSTRAINT "PayoutAccount_requisites_check"
        CHECK (jsonb_typeof("requisites") = 'object' AND length("shopId") > 0);

-- Гостевая ссылка: email с «@», срок жизни позже создания.
ALTER TABLE "orders"."GuestOrderAccess"
    ADD CONSTRAINT "GuestOrderAccess_email_check"
        CHECK ("email" LIKE '%@%' AND "expiresAt" > "createdAt");

-- Бэкфилл долей платежей (этап 6.4): у существующих платежей появляется одна доля
-- по их заказу; статус выводится из статуса платежа.
INSERT INTO "payments"."PaymentSplit"
    ("id", "paymentId", "orderId", "amountMinor", "platformFeeMinor", "sellerPayoutMinor",
     "status", "captureMode", "capturedAt", "cancelledAt", "createdAt", "updatedAt")
SELECT
    gen_random_uuid()::text,
    p."id",
    p."orderId",
    p."amountMinor",
    p."platformFeeMinor",
    p."sellerPayoutMinor",
    CASE
        WHEN p."status"::text IN ('SUCCEEDED', 'CAPTURED') THEN 'CAPTURED'::"payments"."PaymentSplitStatus"
        WHEN p."status"::text IN ('FAILED', 'CANCELLED') THEN 'CANCELLED'::"payments"."PaymentSplitStatus"
        WHEN p."status"::text = 'REFUNDED' THEN 'REFUNDED'::"payments"."PaymentSplitStatus"
        ELSE 'AUTHORIZED'::"payments"."PaymentSplitStatus"
    END,
    'ON_ACCEPT'::"payments"."PaymentCaptureMode",
    CASE WHEN p."status"::text IN ('SUCCEEDED', 'CAPTURED') THEN COALESCE(p."paidAt", p."createdAt") END,
    CASE WHEN p."status"::text IN ('FAILED', 'CANCELLED') THEN p."updatedAt" END,
    p."createdAt",
    p."updatedAt"
FROM "payments"."Payment" p
WHERE NOT EXISTS (
    SELECT 1 FROM "payments"."PaymentSplit" s WHERE s."paymentId" = p."id"
);

-- Снимок email покупателя у существующих заказов и checkout (этап 6.5): берётся из
-- аккаунта, чтобы гостевая привязка и поиск по email работали и для старых заказов.
UPDATE "orders"."Order" o
   SET "buyerEmailSnapshot" = a."email"
  FROM "identity"."Account" a
 WHERE a."id" = o."buyerUserId"
   AND o."buyerEmailSnapshot" IS NULL;

UPDATE "orders"."Checkout" c
   SET "buyerEmail" = a."email"
  FROM "identity"."Account" a
 WHERE a."id" = c."buyerUserId"
   AND c."buyerEmail" IS NULL;

-- Шаблон письма со ссылкой отслеживания заказа (этап 6.5, `ORD-05`): ссылка
-- относительная, `webUrl` подставляет воркер из WEB_PUBLIC_URL.
INSERT INTO "notifications"."NotificationTemplate"
    ("id", "code", "channel", "version", "subject", "body", "variables", "isActive", "updatedAt")
VALUES
    (
        'tpl-order-track-link-v1',
        'order.track_link',
        'EMAIL',
        1,
        'Заказ {{orderNumber}} — ссылка для отслеживания',
        $mail$Здравствуйте!

Заказ {{orderNumber}} оформлен. Отследить его статус, отменить (если бренд ещё не принял заказ) или сообщить о проблеме можно по ссылке:

{{webUrl}}{{link}}

Ссылка действует до {{expiresAt}}. Если вы не оформляли заказ, просто проигнорируйте это письмо.

—
ARTIMA$mail$,
        ARRAY['orderNumber', 'link', 'webUrl', 'expiresAt'],
        true,
        CURRENT_TIMESTAMP
    )
ON CONFLICT ("code", "channel", "version") DO NOTHING;

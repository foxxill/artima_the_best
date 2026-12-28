-- CreateEnum
CREATE TYPE "shops"."ShopRole" AS ENUM ('SHOP_OWNER', 'SHOP_ADMIN', 'SHOP_CATALOG', 'SHOP_ORDERS', 'SHOP_FINANCE', 'SHOP_VIEWER');

-- CreateEnum
CREATE TYPE "shops"."InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'REVOKED', 'EXPIRED');

-- CreateTable
CREATE TABLE "shops"."ShopMember" (
    "shopId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "role" "shops"."ShopRole" NOT NULL,
    "invitedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopMember_pkey" PRIMARY KEY ("shopId","accountId")
);

-- CreateTable
CREATE TABLE "shops"."ShopInvitation" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "shops"."ShopRole" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" "shops"."InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "invitedByUserId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "acceptedByUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShopMember_accountId_idx" ON "shops"."ShopMember"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "ShopInvitation_tokenHash_key" ON "shops"."ShopInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX "ShopInvitation_shopId_status_idx" ON "shops"."ShopInvitation"("shopId", "status");

-- CreateIndex
CREATE INDEX "ShopInvitation_email_idx" ON "shops"."ShopInvitation"("email");

-- AddForeignKey
ALTER TABLE "shops"."ShopMember" ADD CONSTRAINT "ShopMember_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"."Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shops"."ShopInvitation" ADD CONSTRAINT "ShopInvitation_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"."Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Одно ожидающее приглашение на email в бренде (этап 3.4): повторное приглашение
-- обновляет срок и роль существующей записи, а не создаёт вторую.
CREATE UNIQUE INDEX "ShopInvitation_pending_uq"
    ON "shops"."ShopInvitation"("shopId", "email")
    WHERE "status" = 'PENDING';

-- Инварианты этапа 3.4: владелец один и живёт в `Shop.ownerUserId`, поэтому роль
-- `SHOP_OWNER` в участниках и приглашениях запрещена; email приглашения корректен,
-- срок приглашения позже создания.
ALTER TABLE "shops"."ShopMember"
    ADD CONSTRAINT "ShopMember_role_chk" CHECK ("role" <> 'SHOP_OWNER');

ALTER TABLE "shops"."ShopInvitation"
    ADD CONSTRAINT "ShopInvitation_role_chk" CHECK ("role" <> 'SHOP_OWNER'),
    ADD CONSTRAINT "ShopInvitation_email_chk" CHECK ("email" ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    ADD CONSTRAINT "ShopInvitation_expires_chk" CHECK ("expiresAt" > "createdAt");

-- Шаблон письма-приглашения в команду бренда (этап 3.4, AUTH-07): ссылка относительная,
-- домен витрины подставляет воркер (D-07).
INSERT INTO "notifications"."NotificationTemplate"
    ("id", "code", "channel", "version", "subject", "body", "variables", "isActive", "updatedAt")
VALUES
    (
        'tpl-team-invitation-v1',
        'team.invitation',
        'EMAIL',
        1,
        'Приглашение в команду бренда «{{brandName}}» — ARTIMA',
        $mail$Здравствуйте!

{{inviterName}} приглашает вас в команду бренда «{{brandName}}» на ARTIMA в роли «{{roleTitle}}».

Принять или отклонить приглашение: {{webUrl}}{{link}}

Приглашение действует до {{expiresAt}}. Если вы не ожидали это письмо, просто проигнорируйте его.

—
ARTIMA$mail$,
        ARRAY['inviterName', 'brandName', 'roleTitle', 'link', 'webUrl', 'expiresAt'],
        true,
        CURRENT_TIMESTAMP
    )
ON CONFLICT ("code", "channel", "version") DO NOTHING;

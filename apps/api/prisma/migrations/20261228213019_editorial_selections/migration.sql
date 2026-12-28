-- CreateEnum
CREATE TYPE "editorial"."EditorialSelectionTarget" AS ENUM ('PRODUCT', 'BRAND');

-- CreateEnum
CREATE TYPE "editorial"."EditorialSelectionStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'REVOKED');

-- AlterTable
ALTER TABLE "editorial"."Collection" ADD COLUMN     "curatorName" TEXT;

-- AlterTable
ALTER TABLE "shops"."Shop" ADD COLUMN     "approvedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "editorial"."EditorialSelection" (
    "id" TEXT NOT NULL,
    "targetType" "editorial"."EditorialSelectionTarget" NOT NULL,
    "targetId" TEXT NOT NULL,
    "collectionId" TEXT,
    "status" "editorial"."EditorialSelectionStatus" NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdByUserId" TEXT NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EditorialSelection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EditorialSelection_targetType_targetId_status_idx" ON "editorial"."EditorialSelection"("targetType", "targetId", "status");

-- CreateIndex
CREATE INDEX "EditorialSelection_status_expiresAt_idx" ON "editorial"."EditorialSelection"("status", "expiresAt");

-- AddForeignKey
ALTER TABLE "editorial"."EditorialSelection" ADD CONSTRAINT "EditorialSelection_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "editorial"."Collection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Инварианты этапа 4.5: активная метка на объект одна (частичный уникальный индекс),
-- отзыв всегда с датой, подпись куратора ограничена по длине.
CREATE UNIQUE INDEX "EditorialSelection_active_uq"
    ON "editorial"."EditorialSelection"("targetType", "targetId")
    WHERE "status" = 'ACTIVE';

ALTER TABLE "editorial"."EditorialSelection"
    ADD CONSTRAINT "EditorialSelection_target_chk" CHECK (length("targetId") > 0),
    ADD CONSTRAINT "EditorialSelection_revoked_chk" CHECK (("status" = 'REVOKED') = ("revokedAt" IS NOT NULL));

ALTER TABLE "editorial"."Collection"
    ADD CONSTRAINT "Collection_curator_chk" CHECK ("curatorName" IS NULL OR length("curatorName") <= 120);

-- Дата допуска бренда (CAT-14, PUB-14): бэкфилл по журналу решений модерации.
UPDATE "shops"."Shop" s
SET "approvedAt" = (
    SELECT MIN(e."createdAt")
    FROM "shops"."ShopModerationEvent" e
    WHERE e."shopId" = s."id"
      AND e."toStatus" = 'ACTIVE'
      AND e."action" = 'APPROVE'
)
WHERE s."approvedAt" IS NULL
  AND s."status" IN ('ACTIVE', 'ON_VACATION', 'RESTRICTED', 'SUSPENDED');

-- Письма редакции (этап 4.5): автоснятие метки по сроку (D-17) и автоскрытие товара
-- из подборки (CAT-16). Ссылки относительные, домен витрины подставляет воркер.
INSERT INTO "notifications"."NotificationTemplate"
    ("id", "code", "channel", "version", "subject", "body", "variables", "isActive", "updatedAt")
VALUES
    (
        'tpl-editorial-selection-expired-v1',
        'editorial.selection_expired',
        'EMAIL',
        1,
        'Метка «Выбор редакции» снята по сроку — ARTIMA',
        $mail$Здравствуйте!

Срок метки «Выбор редакции» на {{targetTitle}} истёк {{expiredAt}} — метка снята автоматически.

Поставьте новую метку в админке, если хотите продлить ротацию: {{webUrl}}{{link}}

—
ARTIMA$mail$,
        ARRAY['targetTitle', 'expiredAt', 'link', 'webUrl'],
        true,
        CURRENT_TIMESTAMP
    ),
    (
        'tpl-editorial-collection-item-hidden-v1',
        'editorial.collection_item_hidden',
        'EMAIL',
        1,
        'Товар скрыт из подборки «{{collectionTitle}}» — ARTIMA',
        $mail$Здравствуйте!

Товар «{{productTitle}}» стал недоступен на витрине и автоматически убран из подборки «{{collectionTitle}}».

Проверьте состав подборки: {{webUrl}}{{link}}

—
ARTIMA$mail$,
        ARRAY['productTitle', 'collectionTitle', 'link', 'webUrl'],
        true,
        CURRENT_TIMESTAMP
    )
ON CONFLICT ("code", "channel", "version") DO NOTHING;

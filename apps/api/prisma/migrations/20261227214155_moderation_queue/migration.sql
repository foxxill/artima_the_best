-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "catalog"."ProductReviewState" ADD VALUE 'PENDING';
ALTER TYPE "catalog"."ProductReviewState" ADD VALUE 'IN_REVIEW';

-- AlterTable
ALTER TABLE "catalog"."Product" ADD COLUMN     "reviewDeadlineAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "catalog"."ProductModerationEvent" ADD COLUMN     "decisionCode" TEXT,
ADD COLUMN     "fieldReasons" JSONB NOT NULL DEFAULT '{}',
ADD COLUMN     "policyVersion" TEXT,
ADD COLUMN     "scope" TEXT NOT NULL DEFAULT 'PRODUCT';

-- CreateTable
CREATE TABLE "catalog"."ModerationReason" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "field" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModerationReason_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ModerationReason_code_key" ON "catalog"."ModerationReason"("code");

-- CreateIndex
CREATE INDEX "ProductModerationEvent_action_createdAt_idx" ON "catalog"."ProductModerationEvent"("action", "createdAt");

-- Срок решения есть только пока товар ждёт модератора (этап 2.3).
-- Сравнение через `::text`: новые значения enum нельзя использовать в той же транзакции,
-- что и `ALTER TYPE ... ADD VALUE`.
ALTER TABLE "catalog"."Product"
  ADD CONSTRAINT "Product_review_deadline_chk" CHECK (
    "reviewDeadlineAt" IS NULL OR "reviewState"::text IN ('PENDING', 'IN_REVIEW')
  );

-- Индекс очереди модерации: выборка по состоянию проверки от старых к новым.
CREATE INDEX "Product_reviewState_submittedAt_idx" ON "catalog"."Product"("reviewState", "submittedAt");

-- Словарь причин модерации (этап 2.3, ADM-07): коды — данные, тексты правит админка.
INSERT INTO "catalog"."ModerationReason" ("id", "code", "label", "field", "updatedAt") VALUES
  ('moderation-reason-low-quality-photo', 'LOW_QUALITY_PHOTO', 'Фото низкого качества', 'images', CURRENT_TIMESTAMP),
  ('moderation-reason-missing-photo', 'MISSING_PHOTO', 'Не хватает фотографий', 'images', CURRENT_TIMESTAMP),
  ('moderation-reason-duplicate-photo', 'DUPLICATE_PHOTO', 'Повторяющиеся фотографии', 'images', CURRENT_TIMESTAMP),
  ('moderation-reason-description-short', 'DESCRIPTION_SHORT', 'Описание неполное', 'description', CURRENT_TIMESTAMP),
  ('moderation-reason-misleading', 'MISLEADING', 'Описание вводит в заблуждение', 'description', CURRENT_TIMESTAMP),
  ('moderation-reason-banned-words', 'BANNED_WORDS', 'Запрещённые слова', 'description', CURRENT_TIMESTAMP),
  ('moderation-reason-attributes-missing', 'ATTRIBUTES_MISSING', 'Не заполнены характеристики', 'attributes', CURRENT_TIMESTAMP),
  ('moderation-reason-price-suspicious', 'PRICE_SUSPICIOUS', 'Подозрительная цена', 'price', CURRENT_TIMESTAMP),
  ('moderation-reason-counterfeit', 'COUNTERFEIT', 'Подделка или реплика', NULL, CURRENT_TIMESTAMP),
  ('moderation-reason-prohibited-item', 'PROHIBITED_ITEM', 'Запрещённый товар', NULL, CURRENT_TIMESTAMP),
  ('moderation-reason-other', 'OTHER', 'Другое', NULL, CURRENT_TIMESTAMP);

-- Шаблоны писем о решениях модерации (этап 2.3, ADR-0010): тексты — данные, ссылка относительная.
INSERT INTO "notifications"."NotificationTemplate"
    ("id", "code", "channel", "version", "subject", "body", "variables", "isActive", "updatedAt")
VALUES
    (
        'tpl-moderation-request-changes-v1',
        'moderation.changes_requested',
        'EMAIL',
        1,
        'Товар требует исправлений — ARTIMA',
        $mail$Здравствуйте, {{displayName}}!

Модератор вернул товар «{{productTitle}}» на исправление.

Что поправить: {{message}}

Карточка товара в кабинете бренда: {{webUrl}}{{link}}

—
ARTIMA$mail$,
        ARRAY['displayName', 'productTitle', 'message', 'link', 'webUrl'],
        true,
        CURRENT_TIMESTAMP
    ),
    (
        'tpl-moderation-hidden-v1',
        'moderation.hidden',
        'EMAIL',
        1,
        'Товар скрыт модератором — ARTIMA',
        $mail$Здравствуйте, {{displayName}}!

Товар «{{productTitle}}» скрыт модератором и не показывается покупателям.

Причина для бренда: {{message}}

Карточка товара в кабинете бренда: {{webUrl}}{{link}}

—
ARTIMA$mail$,
        ARRAY['displayName', 'productTitle', 'message', 'link', 'webUrl'],
        true,
        CURRENT_TIMESTAMP
    )
ON CONFLICT ("code", "channel", "version") DO NOTHING;

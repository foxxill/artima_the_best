-- AlterTable
ALTER TABLE "shops"."BrandApplication" ADD COLUMN     "curatorUserId" TEXT;

-- AlterTable
ALTER TABLE "shops"."ShopModerationEvent" ADD COLUMN     "checklist" JSONB,
ADD COLUMN     "reasonCode" TEXT;

-- CreateTable
CREATE TABLE "shops"."ApplicationReason" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "action" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApplicationReason_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shops"."BrandNote" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrandNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shops"."OnboardingChecklist" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "steps" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OnboardingChecklist_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ApplicationReason_code_key" ON "shops"."ApplicationReason"("code");

-- CreateIndex
CREATE INDEX "BrandNote_shopId_createdAt_idx" ON "shops"."BrandNote"("shopId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OnboardingChecklist_shopId_key" ON "shops"."OnboardingChecklist"("shopId");

-- CreateIndex
CREATE INDEX "BrandApplication_curatorUserId_idx" ON "shops"."BrandApplication"("curatorUserId");

-- AddForeignKey
ALTER TABLE "shops"."BrandNote" ADD CONSTRAINT "BrandNote_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"."Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shops"."OnboardingChecklist" ADD CONSTRAINT "OnboardingChecklist_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"."Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Инварианты этапа 3.2: чек-лист — объект, шаги онбординга — массив, заметка непустая,
-- код причины — верхний регистр с подчёркиваниями.
ALTER TABLE "shops"."ShopModerationEvent"
    ADD CONSTRAINT "ShopModerationEvent_checklist_chk"
        CHECK ("checklist" IS NULL OR jsonb_typeof("checklist") = 'object');

ALTER TABLE "shops"."BrandNote"
    ADD CONSTRAINT "BrandNote_body_chk" CHECK (length(btrim("body")) > 0);

ALTER TABLE "shops"."OnboardingChecklist"
    ADD CONSTRAINT "OnboardingChecklist_steps_chk" CHECK (jsonb_typeof("steps") = 'array');

ALTER TABLE "shops"."ApplicationReason"
    ADD CONSTRAINT "ApplicationReason_code_chk" CHECK ("code" ~ '^[A-Z][A-Z0-9_]{1,40}$'),
    ADD CONSTRAINT "ApplicationReason_label_chk" CHECK (length(btrim("label")) > 0);

-- Словарь внутренних причин решения по заявке (ADF-02): код + подпись + действие.
INSERT INTO "shops"."ApplicationReason" ("id", "code", "label", "action", "isActive", "updatedAt")
VALUES
    ('app-reason-meets-criteria', 'MEETS_CRITERIA', 'Соответствует критериям допуска', 'APPROVE', true, CURRENT_TIMESTAMP),
    ('app-reason-incomplete-info', 'INCOMPLETE_INFO', 'Не хватает сведений о бренде или производстве', 'REQUEST_CHANGES', true, CURRENT_TIMESTAMP),
    ('app-reason-image-rights', 'IMAGE_RIGHTS', 'Не подтверждены права на изображения', 'REQUEST_CHANGES', true, CURRENT_TIMESTAMP),
    ('app-reason-assortment-mismatch', 'ASSORTMENT_MISMATCH', 'Ассортимент не подходит площадке', 'REJECT', true, CURRENT_TIMESTAMP),
    ('app-reason-authorship-doubt', 'AUTHORSHIP_DOUBT', 'Есть сомнения в авторстве работ', 'REJECT', true, CURRENT_TIMESTAMP),
    ('app-reason-quality-low', 'QUALITY_LOW', 'Качество исполнения ниже требований', 'REJECT', true, CURRENT_TIMESTAMP),
    ('app-reason-capacity-low', 'CAPACITY_LOW', 'Недостаточная производственная ёмкость', 'REJECT', true, CURRENT_TIMESTAMP),
    ('app-reason-category-closed', 'CATEGORY_CLOSED', 'Категория или регион пока закрыты', 'WAITLIST', true, CURRENT_TIMESTAMP),
    ('app-reason-other', 'OTHER', 'Другая причина', NULL, true, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

-- Шаблон письма о решении по заявке (этап 3.2): публичное сообщение куратора.
INSERT INTO "notifications"."NotificationTemplate"
    ("id", "code", "channel", "version", "subject", "body", "variables", "isActive", "updatedAt")
VALUES
    (
        'tpl-application-decision-v1',
        'application.decision',
        'EMAIL',
        1,
        'Решение по заявке бренда — ARTIMA',
        $mail$Здравствуйте, {{displayName}}!

{{decisionTitle}} по заявке бренда «{{brandName}}».

{{publicMessage}}

Статус заявки и переписка доступны в кабинете бренда: {{webUrl}}{{link}}

—
ARTIMA$mail$,
        ARRAY['displayName', 'brandName', 'decisionTitle', 'publicMessage', 'link', 'webUrl'],
        true,
        CURRENT_TIMESTAMP
    )
ON CONFLICT ("code", "channel", "version") DO NOTHING;

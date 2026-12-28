-- Этап 3.1: заявка бренда v2 — стадии, черновик, переписка (PRODUCT_MAP §4.1, §5.1).
-- Старая плоская таблица 1:1 переносится в новую форму: поля → `submittedPayload`,
-- стадия — из статуса бренда. История решений остаётся в `ShopModerationEvent`.

-- CreateEnum
CREATE TYPE "shops"."ApplicationStage" AS ENUM ('DRAFT', 'SUBMITTED', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'WAITLISTED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "shops"."ApplicationMessageAuthor" AS ENUM ('APPLICANT', 'CURATOR', 'SYSTEM');

-- CreateTable
CREATE TABLE "shops"."BrandApplication_new" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "stage" "shops"."ApplicationStage" NOT NULL DEFAULT 'DRAFT',
    "draftPayload" JSONB,
    "submittedPayload" JSONB,
    "brandName" TEXT,
    "contactEmail" TEXT,
    "categoryIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "priceFromMinor" INTEGER,
    "priceToMinor" INTEGER,
    "publicTokenHash" TEXT,
    "submittedAt" TIMESTAMP(3),
    "decisionAt" TIMESTAMP(3),
    "reapplyAfter" TIMESTAMP(3),
    "waitlistReason" TEXT,
    "reviewMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BrandApplication_new_pkey" PRIMARY KEY ("id")
);

-- Перенос существующих заявок
INSERT INTO "shops"."BrandApplication_new" (
    "id", "shopId", "stage", "submittedPayload", "brandName", "contactEmail",
    "submittedAt", "decisionAt", "reapplyAfter", "reviewMessage", "createdAt", "updatedAt"
)
SELECT
    gen_random_uuid()::text,
    a."shopId",
    CASE s."status"
        WHEN 'PENDING_REVIEW' THEN 'SUBMITTED'
        WHEN 'CHANGES_REQUESTED' THEN 'CHANGES_REQUESTED'
        WHEN 'REJECTED' THEN 'REJECTED'
        WHEN 'ACTIVE' THEN 'APPROVED'
        WHEN 'SUSPENDED' THEN 'APPROVED'
        WHEN 'CLOSED' THEN 'APPROVED'
        ELSE 'DRAFT'
    END::"shops"."ApplicationStage",
    jsonb_build_object(
        'contact', jsonb_build_object('name', a."contactPerson", 'email', a."contactEmail"),
        'legal', jsonb_build_object('legalName', a."legalName", 'inn', a."inn"),
        'production', jsonb_build_object('description', a."productionDescription"),
        'portfolio', jsonb_build_object('urls', to_jsonb(a."portfolioUrls"))
    ),
    s."name",
    a."contactEmail",
    a."submittedAt",
    CASE
        WHEN s."status" IN ('ACTIVE', 'SUSPENDED', 'CLOSED', 'REJECTED') THEN a."updatedAt"
    END,
    CASE
        WHEN s."status" = 'REJECTED' THEN a."updatedAt" + INTERVAL '90 days'
    END,
    a."reviewMessage",
    a."submittedAt",
    a."updatedAt"
FROM "shops"."BrandApplication" a
JOIN "shops"."Shop" s ON s."id" = a."shopId";

-- DropTable
DROP TABLE "shops"."BrandApplication";

-- Rename
ALTER TABLE "shops"."BrandApplication_new" RENAME TO "BrandApplication";
ALTER TABLE "shops"."BrandApplication" RENAME CONSTRAINT "BrandApplication_new_pkey" TO "BrandApplication_pkey";

-- CreateTable
CREATE TABLE "shops"."ApplicationMessage" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "authorRole" "shops"."ApplicationMessageAuthor" NOT NULL,
    "authorUserId" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BrandApplication_shopId_createdAt_idx" ON "shops"."BrandApplication"("shopId", "createdAt");

-- CreateIndex
CREATE INDEX "BrandApplication_stage_submittedAt_idx" ON "shops"."BrandApplication"("stage", "submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BrandApplication_publicTokenHash_key" ON "shops"."BrandApplication"("publicTokenHash");

-- CreateIndex
CREATE INDEX "ApplicationMessage_applicationId_createdAt_idx" ON "shops"."ApplicationMessage"("applicationId", "createdAt");

-- Одна активная заявка на бренд: черновик, поданная, на рассмотрении или с запросом уточнений.
CREATE UNIQUE INDEX "BrandApplication_active_shop_uq"
    ON "shops"."BrandApplication"("shopId")
    WHERE "stage" IN ('DRAFT', 'SUBMITTED', 'IN_REVIEW', 'CHANGES_REQUESTED');

-- Инварианты стадий, денег и JSON-блоков.
ALTER TABLE "shops"."BrandApplication"
    ADD CONSTRAINT "BrandApplication_submitted_chk"
        CHECK ("stage" = 'DRAFT' OR "submittedAt" IS NOT NULL),
    ADD CONSTRAINT "BrandApplication_decision_chk"
        CHECK ("stage" NOT IN ('APPROVED', 'REJECTED', 'WAITLISTED') OR "decisionAt" IS NOT NULL),
    ADD CONSTRAINT "BrandApplication_reapply_chk"
        CHECK ("stage" <> 'REJECTED' OR "reapplyAfter" IS NOT NULL),
    ADD CONSTRAINT "BrandApplication_waitlist_chk"
        CHECK ("stage" <> 'WAITLISTED' OR "waitlistReason" IS NOT NULL),
    ADD CONSTRAINT "BrandApplication_price_chk"
        CHECK (
            ("priceFromMinor" IS NULL OR "priceFromMinor" >= 0)
            AND ("priceToMinor" IS NULL OR "priceToMinor" >= 0)
            AND ("priceFromMinor" IS NULL OR "priceToMinor" IS NULL OR "priceFromMinor" <= "priceToMinor")
        ),
    ADD CONSTRAINT "BrandApplication_payload_chk"
        CHECK (
            ("draftPayload" IS NULL OR jsonb_typeof("draftPayload") = 'object')
            AND ("submittedPayload" IS NULL OR jsonb_typeof("submittedPayload") = 'object')
        );

ALTER TABLE "shops"."ApplicationMessage"
    ADD CONSTRAINT "ApplicationMessage_body_chk" CHECK (length(btrim("body")) > 0);

-- AddForeignKey
ALTER TABLE "shops"."BrandApplication" ADD CONSTRAINT "BrandApplication_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"."Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shops"."ApplicationMessage" ADD CONSTRAINT "ApplicationMessage_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "shops"."BrandApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Шаблон письма о приёме заявки (PUB-26): ссылка на публичный статус без входа.
INSERT INTO "notifications"."NotificationTemplate"
    ("id", "code", "channel", "version", "subject", "body", "variables", "isActive", "updatedAt")
VALUES
    (
        'tpl-application-submitted-v1',
        'application.submitted',
        'EMAIL',
        1,
        'Заявка бренда получена — ARTIMA',
        $mail$Здравствуйте, {{displayName}}!

Заявка бренда «{{brandName}}» получена. Куратор ARTIMA изучит её и ответит в течение 10 рабочих дней.

Статус заявки и переписка доступны по ссылке (вход не нужен): {{webUrl}}{{link}}

—
ARTIMA$mail$,
        ARRAY['displayName', 'brandName', 'link', 'webUrl'],
        true,
        CURRENT_TIMESTAMP
    )
ON CONFLICT ("code", "channel", "version") DO NOTHING;

-- CreateEnum
CREATE TYPE "shops"."VerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- AlterTable
ALTER TABLE "shops"."OnboardingChecklist" ADD COLUMN     "goLiveRequestedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "shops"."AgreementDocument" (
    "id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "isDraft" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgreementDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shops"."SellerAgreement" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "acceptedByUserId" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SellerAgreement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shops"."VerificationCase" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "status" "shops"."VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "provider" TEXT NOT NULL,
    "providerReference" TEXT,
    "documents" JSONB NOT NULL DEFAULT '[]',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VerificationCase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AgreementDocument_version_key" ON "shops"."AgreementDocument"("version");

-- CreateIndex
CREATE UNIQUE INDEX "SellerAgreement_shopId_documentId_key" ON "shops"."SellerAgreement"("shopId", "documentId");

-- CreateIndex
CREATE INDEX "SellerAgreement_shopId_acceptedAt_idx" ON "shops"."SellerAgreement"("shopId", "acceptedAt");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationCase_shopId_key" ON "shops"."VerificationCase"("shopId");

-- AddForeignKey
ALTER TABLE "shops"."SellerAgreement" ADD CONSTRAINT "SellerAgreement_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"."Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shops"."SellerAgreement" ADD CONSTRAINT "SellerAgreement_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "shops"."AgreementDocument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shops"."VerificationCase" ADD CONSTRAINT "VerificationCase_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "shops"."Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Инварианты этапа 3.3: версия, название и текст договора непустые, провайдер указан,
-- документы проверки — JSON-массив.
ALTER TABLE "shops"."AgreementDocument"
    ADD CONSTRAINT "AgreementDocument_version_chk" CHECK (length(btrim("version")) > 0),
    ADD CONSTRAINT "AgreementDocument_title_chk" CHECK (length(btrim("title")) > 0),
    ADD CONSTRAINT "AgreementDocument_body_chk" CHECK (length(btrim("body")) > 0);

ALTER TABLE "shops"."SellerAgreement"
    ADD CONSTRAINT "SellerAgreement_version_chk" CHECK (length(btrim("version")) > 0);

ALTER TABLE "shops"."VerificationCase"
    ADD CONSTRAINT "VerificationCase_provider_chk" CHECK (length(btrim("provider")) > 0),
    ADD CONSTRAINT "VerificationCase_documents_chk" CHECK (jsonb_typeof("documents") = 'array');

-- Договор продавца v1 (STF-05): текст — проект до юридического утверждения (D-03),
-- поэтому `isDraft = true` и пометка в интерфейсе. Новые версии публикуются миграцией.
INSERT INTO "shops"."AgreementDocument"
    ("id", "version", "title", "body", "isDraft", "isActive", "publishedAt", "updatedAt")
VALUES
    (
        'agreement-doc-v1',
        'v1',
        'Договор продавца ARTIMA',
        $agreement$ПРОЕКТ, ТРЕБУЕТ ЮРИДИЧЕСКОГО УТВЕРЖДЕНИЯ (D-03).

1. Бренд размещает товары на маркетплейсе ARTIMA от своего имени и указывает достоверные сведения о себе.
2. Бренд подтверждает авторство работ и права на изображения, загруженные в карточки и Brand Space.
3. ARTIMA принимает оплату покупателя, удерживает комиссию по действующему тарифу и перечисляет остаток на счёт бренда после периода удержания.
4. Бренд соблюдает сроки изготовления и отправки, указанные в карточке товара, и стандарт возвратов площадки.
5. ARTIMA вправе скрыть карточку или приостановить бренд при нарушении правил площадки, уведомив бренд в кабинете.

Актуальная версия договора всегда доступна в кабинете бренда в разделе «Документы».$agreement$,
        true,
        true,
        CURRENT_TIMESTAMP,
        CURRENT_TIMESTAMP
    )
ON CONFLICT ("version") DO NOTHING;

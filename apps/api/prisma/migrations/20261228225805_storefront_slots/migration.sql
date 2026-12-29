-- CreateEnum
CREATE TYPE "editorial"."StorefrontPlace" AS ENUM ('HOME', 'CATEGORY');

-- CreateEnum
CREATE TYPE "editorial"."StorefrontSlotSource" AS ENUM ('EDITORIAL', 'PROMO', 'AUTO');

-- CreateEnum
CREATE TYPE "editorial"."StorefrontSlotTarget" AS ENUM ('COLLECTION', 'PRODUCT', 'BRAND', 'CATEGORY');

-- CreateTable
CREATE TABLE "editorial"."StorefrontSlot" (
    "id" TEXT NOT NULL,
    "place" "editorial"."StorefrontPlace" NOT NULL,
    "categorySlug" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "source" "editorial"."StorefrontSlotSource" NOT NULL DEFAULT 'EDITORIAL',
    "targetType" "editorial"."StorefrontSlotTarget" NOT NULL,
    "targetId" TEXT NOT NULL,
    "title" TEXT,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "createdByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StorefrontSlot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StorefrontSlot_place_categorySlug_position_idx" ON "editorial"."StorefrontSlot"("place", "categorySlug", "position");

-- Инварианты этапа 4.6: раздел указан только у места `CATEGORY`, объект не пустой, порядок
-- не отрицателен, период корректен, заголовок ограничен по длине.
ALTER TABLE "editorial"."StorefrontSlot"
    ADD CONSTRAINT "StorefrontSlot_place_chk" CHECK (("place" = 'CATEGORY') = ("categorySlug" IS NOT NULL)),
    ADD CONSTRAINT "StorefrontSlot_target_chk" CHECK (length("targetId") > 0),
    ADD CONSTRAINT "StorefrontSlot_position_chk" CHECK ("position" >= 0),
    ADD CONSTRAINT "StorefrontSlot_period_chk" CHECK ("startsAt" IS NULL OR "endsAt" IS NULL OR "endsAt" > "startsAt"),
    ADD CONSTRAINT "StorefrontSlot_title_chk" CHECK ("title" IS NULL OR length("title") <= 120);

-- Позиция слота в месте уникальна: главная и каждый раздел — отдельные частичные индексы
-- (у `HOME` раздел `NULL`, обычный уникальный индекс его бы не удержал).
CREATE UNIQUE INDEX "StorefrontSlot_home_position_uq"
    ON "editorial"."StorefrontSlot"("position")
    WHERE "place" = 'HOME';

CREATE UNIQUE INDEX "StorefrontSlot_category_position_uq"
    ON "editorial"."StorefrontSlot"("categorySlug", "position")
    WHERE "place" = 'CATEGORY';

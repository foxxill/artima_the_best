-- Этап 1.1 программы: словарь характеристик категорий (ADR-0006).
-- Определения и опции — данные (меняются админкой), значения товара — узкая таблица.
-- CHECK-ограничения и частичный уникальный индекс Prisma не умеет, поэтому вручную.

-- CreateEnum
CREATE TYPE "catalog"."AttributeType" AS ENUM ('SELECT', 'MULTISELECT', 'NUMBER', 'TEXT', 'BOOL', 'DIMENSIONS');

-- AlterTable
ALTER TABLE "catalog"."Category" ADD COLUMN     "heroText" TEXT,
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "seoDescription" TEXT,
ADD COLUMN     "seoTitle" TEXT;

-- CreateTable
CREATE TABLE "catalog"."AttributeDefinition" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "includeDescendants" BOOLEAN NOT NULL DEFAULT true,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "help" TEXT,
    "type" "catalog"."AttributeType" NOT NULL,
    "unit" TEXT,
    "isRequired" BOOLEAN NOT NULL DEFAULT false,
    "isFilterable" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttributeDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog"."AttributeOption" (
    "id" TEXT NOT NULL,
    "definitionId" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "synonyms" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "position" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttributeOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "catalog"."ProductAttribute" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "definitionId" TEXT NOT NULL,
    "optionId" TEXT,
    "valueText" TEXT,
    "valueNumber" DOUBLE PRECISION,
    "valueBool" BOOLEAN,
    "valueLength" DOUBLE PRECISION,
    "valueWidth" DOUBLE PRECISION,
    "valueHeight" DOUBLE PRECISION,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductAttribute_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AttributeDefinition_categoryId_position_idx" ON "catalog"."AttributeDefinition"("categoryId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "AttributeDefinition_categoryId_code_key" ON "catalog"."AttributeDefinition"("categoryId", "code");

-- CreateIndex
CREATE INDEX "AttributeOption_definitionId_position_idx" ON "catalog"."AttributeOption"("definitionId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "AttributeOption_definitionId_slug_key" ON "catalog"."AttributeOption"("definitionId", "slug");

-- CreateIndex
CREATE INDEX "ProductAttribute_definitionId_optionId_idx" ON "catalog"."ProductAttribute"("definitionId", "optionId");

-- CreateIndex
CREATE INDEX "ProductAttribute_productId_idx" ON "catalog"."ProductAttribute"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductAttribute_productId_definitionId_optionId_key" ON "catalog"."ProductAttribute"("productId", "definitionId", "optionId");


-- AddForeignKey
ALTER TABLE "catalog"."AttributeDefinition" ADD CONSTRAINT "AttributeDefinition_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "catalog"."Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."AttributeOption" ADD CONSTRAINT "AttributeOption_definitionId_fkey" FOREIGN KEY ("definitionId") REFERENCES "catalog"."AttributeDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."ProductAttribute" ADD CONSTRAINT "ProductAttribute_productId_fkey" FOREIGN KEY ("productId") REFERENCES "catalog"."Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."ProductAttribute" ADD CONSTRAINT "ProductAttribute_definitionId_fkey" FOREIGN KEY ("definitionId") REFERENCES "catalog"."AttributeDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "catalog"."ProductAttribute" ADD CONSTRAINT "ProductAttribute_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "catalog"."AttributeOption"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Инварианты словаря: код машинный (`material`, `razmer`), единица — только у чисел.
ALTER TABLE "catalog"."AttributeDefinition"
    ADD CONSTRAINT "AttributeDefinition_code_format_chk"
        CHECK ("code" ~ '^[a-z][a-z0-9_-]{1,40}$'),
    ADD CONSTRAINT "AttributeDefinition_position_nonneg_chk" CHECK ("position" >= 0),
    ADD CONSTRAINT "AttributeDefinition_unit_chk"
        CHECK (("type" IN ('NUMBER', 'DIMENSIONS')) = ("unit" IS NOT NULL));

ALTER TABLE "catalog"."AttributeOption"
    ADD CONSTRAINT "AttributeOption_value_nonempty_chk" CHECK (length(btrim("value")) > 0),
    ADD CONSTRAINT "AttributeOption_slug_format_chk" CHECK ("slug" ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
    ADD CONSTRAINT "AttributeOption_position_nonneg_chk" CHECK ("position" >= 0);

-- Ровно одна форма значения: опция, текст, число, флаг или все три оси габаритов.
ALTER TABLE "catalog"."ProductAttribute"
    ADD CONSTRAINT "ProductAttribute_value_shape_chk" CHECK (
        (CASE WHEN "optionId" IS NOT NULL THEN 1 ELSE 0 END)
        + (CASE WHEN "valueText" IS NOT NULL THEN 1 ELSE 0 END)
        + (CASE WHEN "valueNumber" IS NOT NULL THEN 1 ELSE 0 END)
        + (CASE WHEN "valueBool" IS NOT NULL THEN 1 ELSE 0 END)
        + (CASE WHEN num_nonnulls("valueLength", "valueWidth", "valueHeight") = 3 THEN 1 ELSE 0 END)
        = 1
    ),
    ADD CONSTRAINT "ProductAttribute_valueText_nonempty_chk"
        CHECK ("valueText" IS NULL OR length(btrim("valueText")) > 0),
    ADD CONSTRAINT "ProductAttribute_dimensions_chk" CHECK (
        num_nonnulls("valueLength", "valueWidth", "valueHeight") IN (0, 3)
        AND ("valueLength" IS NULL OR "valueLength" > 0)
        AND ("valueWidth" IS NULL OR "valueWidth" > 0)
        AND ("valueHeight" IS NULL OR "valueHeight" > 0)
    );

-- Скалярное значение — одно на пару (товар, определение); мультизначения идут через `optionId`.
CREATE UNIQUE INDEX "ProductAttribute_product_definition_scalar_uq"
    ON "catalog"."ProductAttribute" ("productId", "definitionId")
    WHERE "optionId" IS NULL;

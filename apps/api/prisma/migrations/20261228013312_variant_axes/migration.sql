-- Этап 2.4: оси варианта, SKU в бренде, фото варианта.

ALTER TABLE "catalog"."ProductVariant"
  ADD COLUMN "shopId" TEXT,
  ADD COLUMN "axisValues" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "sku" TEXT,
  ADD COLUMN "imageMediaId" TEXT;

-- Бэкфилл бренда: у существующих вариантов владельца не было.
UPDATE "catalog"."ProductVariant" v
SET "shopId" = p."shopId"
FROM "catalog"."Product" p
WHERE p."id" = v."productId";

ALTER TABLE "catalog"."ProductVariant" ALTER COLUMN "shopId" SET NOT NULL;

-- Имя индекса обязано совпасть с Prisma: ProductVariant_shopId_sku_key.
CREATE UNIQUE INDEX "ProductVariant_shopId_sku_key"
  ON "catalog"."ProductVariant"("shopId", "sku");

-- Оси — всегда JSON-объект.
ALTER TABLE "catalog"."ProductVariant"
  ADD CONSTRAINT "ProductVariant_axis_values_chk" CHECK (jsonb_typeof("axisValues") = 'object');

-- Активная комбинация осей уникальна (порядок ключей в jsonb::text не важен; jsonb_out immutable).
CREATE UNIQUE INDEX "ProductVariant_axes_active_uq"
  ON "catalog"."ProductVariant"("productId", ("axisValues"::text))
  WHERE "isActive" AND "axisValues" <> '{}'::jsonb;

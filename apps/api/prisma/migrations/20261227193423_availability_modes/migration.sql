-- CreateEnum
CREATE TYPE "catalog"."AvailabilityMode" AS ENUM ('IN_STOCK', 'MADE_TO_ORDER', 'PREORDER', 'ONE_OF_A_KIND', 'LIMITED_EDITION');

-- AlterTable
ALTER TABLE "catalog"."Product" ADD COLUMN     "availabilityMode" "catalog"."AvailabilityMode" NOT NULL DEFAULT 'IN_STOCK',
ADD COLUMN     "editionNumber" INTEGER,
ADD COLUMN     "editionSize" INTEGER,
ADD COLUMN     "preorderShipDate" TIMESTAMP(3),
ADD COLUMN     "productionDaysMax" INTEGER,
ADD COLUMN     "productionDaysMin" INTEGER;

-- Бэкфилл (этап 2.1): безлимитный вариант + срок изготовления = изготовление на заказ.
-- `leadTimeDays` был единственной подсказкой о сроке, переносим его в диапазон дней.
UPDATE "catalog"."Product" p
SET "availabilityMode" = 'MADE_TO_ORDER',
    "productionDaysMin" = GREATEST(COALESCE(p."leadTimeDays", 1), 1),
    "productionDaysMax" = GREATEST(COALESCE(p."leadTimeDays", 1), 1)
WHERE p."leadTimeDays" IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM "catalog"."ProductVariant" v
    WHERE v."productId" = p."id" AND v."stockQty" IS NULL
  );

-- Диапазон дней: либо оба пустых, либо оба заданы и упорядочены.
ALTER TABLE "catalog"."Product"
  ADD CONSTRAINT "Product_availability_days_chk" CHECK (
    ("productionDaysMin" IS NULL AND "productionDaysMax" IS NULL)
    OR (
      "productionDaysMin" IS NOT NULL
      AND "productionDaysMax" IS NOT NULL
      AND "productionDaysMin" > 0
      AND "productionDaysMax" >= "productionDaysMin"
      AND "productionDaysMax" <= 365
    )
  );

-- Поля режима: каждый режим разрешает только свои поля (этап 2.1).
-- «Дата предзаказа в будущем» CHECK не выражает (`now()` не immutable) — проверяет домен.
ALTER TABLE "catalog"."Product"
  ADD CONSTRAINT "Product_availability_mode_chk" CHECK (
    CASE "availabilityMode"
      WHEN 'IN_STOCK' THEN
        "productionDaysMin" IS NULL AND "preorderShipDate" IS NULL
        AND "editionSize" IS NULL AND "editionNumber" IS NULL
      WHEN 'MADE_TO_ORDER' THEN
        "productionDaysMin" IS NOT NULL AND "preorderShipDate" IS NULL
        AND "editionSize" IS NULL AND "editionNumber" IS NULL
      WHEN 'PREORDER' THEN
        "preorderShipDate" IS NOT NULL AND "productionDaysMin" IS NULL
        AND "editionSize" IS NULL AND "editionNumber" IS NULL
      WHEN 'ONE_OF_A_KIND' THEN
        "productionDaysMin" IS NULL AND "preorderShipDate" IS NULL
        AND "editionSize" IS NULL AND "editionNumber" IS NULL
      WHEN 'LIMITED_EDITION' THEN
        "productionDaysMin" IS NULL AND "preorderShipDate" IS NULL
        AND "editionSize" IS NOT NULL AND "editionSize" > 0
      ELSE false
    END
  );

-- Номер экземпляра не больше тиража.
ALTER TABLE "catalog"."Product"
  ADD CONSTRAINT "Product_edition_chk" CHECK (
    "editionNumber" IS NULL
    OR ("editionSize" IS NOT NULL AND "editionNumber" >= 1 AND "editionNumber" <= "editionSize")
  );

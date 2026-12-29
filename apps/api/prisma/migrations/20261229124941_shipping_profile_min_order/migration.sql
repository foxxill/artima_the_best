-- AlterTable
ALTER TABLE "logistics"."ShippingProfile" ADD COLUMN     "minOrderMinor" INTEGER;

-- Минимальная сумма заказа не может быть отрицательной (`P2`-поле, этап 6.2).
ALTER TABLE "logistics"."ShippingProfile"
  ADD CONSTRAINT "ShippingProfile_min_order_chk" CHECK ("minOrderMinor" IS NULL OR "minOrderMinor" >= 0);

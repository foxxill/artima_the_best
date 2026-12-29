-- AlterTable
ALTER TABLE "catalog"."StockReservation" ALTER COLUMN "orderId" DROP NOT NULL,
ALTER COLUMN "orderItemId" DROP NOT NULL;

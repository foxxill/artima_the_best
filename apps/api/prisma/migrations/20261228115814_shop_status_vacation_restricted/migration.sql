-- Этап 3.6: статусы бренда «в отпуске» и «ограничен» (PRODUCT_MAP §5.1, STF-59).
-- Отдельной миграцией: новое значение enum нельзя использовать в той же миграции (план §0.6).
ALTER TYPE "shops"."ShopStatus" ADD VALUE 'ON_VACATION';
ALTER TYPE "shops"."ShopStatus" ADD VALUE 'RESTRICTED';

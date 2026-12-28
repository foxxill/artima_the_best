-- CreateEnum
CREATE TYPE "shops"."VacationMode" AS ENUM ('HIDE_BUY', 'EXTEND_LEAD_TIME');

-- AlterTable
ALTER TABLE "shops"."Shop" ADD COLUMN     "closeRequestedAt" TIMESTAMP(3),
ADD COLUMN     "closedAt" TIMESTAMP(3),
ADD COLUMN     "vacationFrom" TIMESTAMP(3),
ADD COLUMN     "vacationMessage" TEXT,
ADD COLUMN     "vacationMode" "shops"."VacationMode",
ADD COLUMN     "vacationTo" TIMESTAMP(3);

-- Инварианты этапа 3.6 (STF-59, STF-66): окно отпуска — пара дат с режимом, статус
-- `ON_VACATION` без окна невозможен, закрытие — только после запроса и в статусе `CLOSED`.
ALTER TABLE "shops"."Shop"
    ADD CONSTRAINT "Shop_vacation_range_chk" CHECK (
        ("vacationFrom" IS NULL AND "vacationTo" IS NULL)
        OR (
            "vacationFrom" IS NOT NULL
            AND "vacationTo" IS NOT NULL
            AND "vacationTo" > "vacationFrom"
        )
    ),
    ADD CONSTRAINT "Shop_vacation_mode_chk" CHECK (
        ("vacationMode" IS NULL) = ("vacationFrom" IS NULL)
    ),
    ADD CONSTRAINT "Shop_vacation_message_chk" CHECK (
        "vacationMessage" IS NULL OR char_length("vacationMessage") <= 300
    ),
    ADD CONSTRAINT "Shop_on_vacation_chk" CHECK (
        "status" <> 'ON_VACATION' OR "vacationFrom" IS NOT NULL
    ),
    ADD CONSTRAINT "Shop_closed_at_chk" CHECK (
        "closedAt" IS NULL OR ("closeRequestedAt" IS NOT NULL AND "closedAt" >= "closeRequestedAt")
    ),
    ADD CONSTRAINT "Shop_closed_status_chk" CHECK (
        "closedAt" IS NULL OR "status" = 'CLOSED'
    );

-- Частичный индекс: выборка брендов с окном отпуска (витрина, кабинет, отчётность).
CREATE INDEX "Shop_vacation_end_idx" ON "shops"."Shop"("vacationTo")
    WHERE "vacationMode" IS NOT NULL;

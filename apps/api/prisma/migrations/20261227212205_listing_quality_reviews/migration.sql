-- CreateEnum
CREATE TYPE "catalog"."ProductReviewState" AS ENUM ('NONE', 'AUTO_REVIEW', 'CHANGES_REQUESTED');

-- AlterTable
ALTER TABLE "catalog"."Product" ADD COLUMN     "qualityIssues" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "qualityScore" INTEGER,
ADD COLUMN     "reviewState" "catalog"."ProductReviewState" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "submittedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "catalog"."BannedWord" (
    "id" TEXT NOT NULL,
    "word" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BannedWord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BannedWord_word_key" ON "catalog"."BannedWord"("word");

-- Оценка автопроверки (этап 2.2) — целое от 0 до 100.
ALTER TABLE "catalog"."Product"
  ADD CONSTRAINT "Product_quality_score_chk" CHECK (
    "qualityScore" IS NULL OR ("qualityScore" >= 0 AND "qualityScore" <= 100)
  );

-- Итог проверки не бывает «наполовину»: оценка и время подачи есть ровно тогда, когда
-- товар проверялся; непроверенный товар хранит пустой список замечаний.
ALTER TABLE "catalog"."Product"
  ADD CONSTRAINT "Product_review_state_chk" CHECK (
    (
      "reviewState" = 'NONE'
      AND "qualityScore" IS NULL
      AND "submittedAt" IS NULL
      AND "qualityIssues" = '[]'::jsonb
    )
    OR (
      "reviewState" <> 'NONE'
      AND "qualityScore" IS NOT NULL
      AND "submittedAt" IS NOT NULL
    )
  );

-- Базовый словарь запрещённых слов (этап 2.2, `AI-B03`): подделки и реплики брендов.
-- Слова хранятся в нижнем регистре: проверка идёт по вхождению без учёта регистра.
INSERT INTO "catalog"."BannedWord" ("id", "word", "comment", "updatedAt") VALUES
  ('banned-word-replica-ru', 'реплика', 'Подделка под бренд', CURRENT_TIMESTAMP),
  ('banned-word-poddelka-ru', 'подделка', 'Подделка под бренд', CURRENT_TIMESTAMP),
  ('banned-word-kopiya-lyuks', 'копия люкс', 'Подделка под бренд', CURRENT_TIMESTAMP),
  ('banned-word-lyuks-kopiya', 'люкс копия', 'Подделка под бренд', CURRENT_TIMESTAMP),
  ('banned-word-replica-en', 'replica', 'Подделка под бренд', CURRENT_TIMESTAMP);

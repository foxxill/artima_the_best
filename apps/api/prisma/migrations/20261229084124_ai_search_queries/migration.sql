-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "ai";

-- CreateEnum
CREATE TYPE "ai"."SearchIntent" AS ENUM ('PRODUCT', 'BRAND', 'MATERIAL', 'GIFT', 'INFO');

-- CreateEnum
CREATE TYPE "ai"."SynonymKind" AS ENUM ('SYNONYM', 'TRANSLIT', 'TYPO');

-- CreateEnum
CREATE TYPE "ai"."SearchFeedbackVerdict" AS ENUM ('USEFUL', 'NOT_RELEVANT');

-- CreateTable
CREATE TABLE "ai"."SearchQuery" (
    "id" TEXT NOT NULL,
    "raw" TEXT NOT NULL,
    "normalized" TEXT NOT NULL,
    "intent" "ai"."SearchIntent" NOT NULL DEFAULT 'PRODUCT',
    "attributes" JSONB NOT NULL DEFAULT '[]',
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SearchQuery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai"."SearchSynonym" (
    "id" TEXT NOT NULL,
    "term" TEXT NOT NULL,
    "canonical" TEXT NOT NULL,
    "kind" "ai"."SynonymKind" NOT NULL DEFAULT 'SYNONYM',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SearchSynonym_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai"."SearchFeedback" (
    "id" TEXT NOT NULL,
    "queryId" TEXT,
    "userId" TEXT,
    "query" TEXT NOT NULL,
    "verdict" "ai"."SearchFeedbackVerdict" NOT NULL,
    "reason" TEXT,
    "productId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SearchFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SearchQuery_normalized_idx" ON "ai"."SearchQuery"("normalized");

-- CreateIndex
CREATE INDEX "SearchQuery_expiresAt_idx" ON "ai"."SearchQuery"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "SearchSynonym_term_key" ON "ai"."SearchSynonym"("term");

-- CreateIndex
CREATE INDEX "SearchSynonym_canonical_idx" ON "ai"."SearchSynonym"("canonical");

-- CreateIndex
CREATE INDEX "SearchFeedback_createdAt_idx" ON "ai"."SearchFeedback"("createdAt");

-- CreateIndex
CREATE INDEX "SearchFeedback_query_idx" ON "ai"."SearchFeedback"("query");

-- Опечатки ищутся по триграммам (`AI-F08`, этап 5.1): расширение contrib-набора Postgres.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Инварианты (этап 5.1): уверенность в диапазоне [0, 1], пустые термины и запросы запрещены.
ALTER TABLE "ai"."SearchQuery"
  ADD CONSTRAINT "SearchQuery_confidence_chk" CHECK ("confidence" >= 0 AND "confidence" <= 1);
ALTER TABLE "ai"."SearchSynonym"
  ADD CONSTRAINT "SearchSynonym_term_chk" CHECK ("term" <> '' AND "canonical" <> '');
ALTER TABLE "ai"."SearchFeedback"
  ADD CONSTRAINT "SearchFeedback_query_chk" CHECK ("query" <> '');

-- Начальный словарь синонимов и транслитерации (`ST-17`, этап 5.1): минимальный набор,
-- расширяется редактором. `term` — нормализованный (нижний регистр, `ё` → `е`).
INSERT INTO "ai"."SearchSynonym" ("id", "term", "canonical", "kind", "isActive", "createdAt", "updatedAt")
VALUES
  -- Транслитерация латиницей: то, что общий транслит-словарь кода не угадывает.
  (gen_random_uuid()::text, 'ceramika', 'керамика', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'keramika', 'керамика', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'pled', 'плед', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'pledy', 'пледы', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'svecha', 'свеча', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'svechi', 'свечи', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'vaza', 'ваза', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'vazy', 'вазы', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'len', 'лен', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'lyon', 'лен', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'derevo', 'дерево', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'steklo', 'стекло', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'serebro', 'серебро', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'zoloto', 'золото', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'bumaga', 'бумага', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'tekstil', 'текстиль', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'sviter', 'свитер', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'plate', 'платье', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'sumka', 'сумка', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'kolco', 'кольцо', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'sergi', 'серьги', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'ukrashenie', 'украшение', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'ukrasheniya', 'украшения', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'podarok', 'подарок', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'posuda', 'посуда', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'chashka', 'чашка', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'kruzhka', 'кружка', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'lampa', 'лампа', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'kartina', 'картина', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'poster', 'постер', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'igrushka', 'игрушка', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'shkatulka', 'шкатулка', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'podushka', 'подушка', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'odeyalo', 'одеяло', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'polotence', 'полотенце', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'skatert', 'скатерть', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'braslet', 'браслет', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'nabor', 'набор', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'chaynik', 'чайник', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'tarelka', 'тарелка', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'kozha', 'кожа', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'sherst', 'шерсть', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'shelk', 'шелк', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'hlopok', 'хлопок', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'farfor', 'фарфор', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'bronza', 'бронза', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'akril', 'акрил', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'akvarel', 'акварель', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'svetilnik', 'светильник', 'TRANSLIT', true, now(), now()),
  (gen_random_uuid()::text, 'torsher', 'торшер', 'TRANSLIT', true, now(), now())
ON CONFLICT ("term") DO NOTHING;

-- Синонимы и словоформы: приводят запрос к слову, которое есть в документе товара.
INSERT INTO "ai"."SearchSynonym" ("id", "term", "canonical", "kind", "isActive", "createdAt", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'кружка', 'чашка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'кружки', 'чашка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'кружку', 'чашка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'торшер', 'лампа', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'торшеры', 'лампа', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'светильник', 'лампа', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'светильники', 'лампа', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'плакат', 'постер', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'плакаты', 'постер', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'кофта', 'свитер', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'кофты', 'свитер', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'джемпер', 'свитер', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'джемперы', 'свитер', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'пуловер', 'свитер', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'пуловеры', 'свитер', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'живопись', 'картина', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'украшения', 'украшение', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'украшений', 'украшение', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'керамическая', 'керамика', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'керамический', 'керамика', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'керамические', 'керамика', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'керамическую', 'керамика', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'керамики', 'керамика', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'керамику', 'керамика', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'керамикой', 'керамика', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'керамике', 'керамика', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'льняной', 'лен', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'льняная', 'лен', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'льняное', 'лен', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'льняные', 'лен', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'льняного', 'лен', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'деревянный', 'дерево', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'деревянная', 'дерево', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'деревянное', 'дерево', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'деревянные', 'дерево', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'деревянного', 'дерево', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'стеклянный', 'стекло', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'стеклянная', 'стекло', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'стеклянное', 'стекло', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'стеклянные', 'стекло', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'серебряный', 'серебро', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'серебряная', 'серебро', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'серебряное', 'серебро', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'серебряные', 'серебро', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'золотой', 'золото', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'золотая', 'золото', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'золотое', 'золото', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'золотые', 'золото', 'SYNONYM', true, now(), now())
ON CONFLICT ("term") DO NOTHING;

INSERT INTO "ai"."SearchSynonym" ("id", "term", "canonical", "kind", "isActive", "createdAt", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'шерстяной', 'шерсть', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'шерстяная', 'шерсть', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'шерстяное', 'шерсть', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'шерстяные', 'шерсть', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'хлопковый', 'хлопок', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'хлопковая', 'хлопок', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'хлопковое', 'хлопок', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'хлопковые', 'хлопок', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'кожаный', 'кожа', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'кожаная', 'кожа', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'кожаное', 'кожа', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'кожаные', 'кожа', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'шелковый', 'шелк', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'шелковая', 'шелк', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'шелковое', 'шелк', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'шелковые', 'шелк', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'бумажный', 'бумага', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'бумажная', 'бумага', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'бумажное', 'бумага', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'бумажные', 'бумага', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'бронзовый', 'бронза', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'бронзовая', 'бронза', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'бронзовое', 'бронза', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'бронзовые', 'бронза', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'фарфоровый', 'фарфор', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'фарфоровая', 'фарфор', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'фарфоровое', 'фарфор', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'фарфоровые', 'фарфор', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'пледы', 'плед', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'пледа', 'плед', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'пледов', 'плед', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'пледом', 'плед', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'вазы', 'ваза', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'вазу', 'ваза', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'ваз', 'ваза', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'вазой', 'ваза', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'свечи', 'свеча', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'свечу', 'свеча', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'свечей', 'свеча', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'свечой', 'свеча', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'чашки', 'чашка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'чашку', 'чашка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'чашек', 'чашка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'тарелки', 'тарелка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'тарелку', 'тарелка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'тарелок', 'тарелка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'лампы', 'лампа', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'лампу', 'лампа', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'ламп', 'лампа', 'SYNONYM', true, now(), now())
ON CONFLICT ("term") DO NOTHING;

INSERT INTO "ai"."SearchSynonym" ("id", "term", "canonical", "kind", "isActive", "createdAt", "updatedAt")
VALUES
  (gen_random_uuid()::text, 'картины', 'картина', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'картину', 'картина', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'картин', 'картина', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'постеры', 'постер', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'постеров', 'постер', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'сумки', 'сумка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'сумку', 'сумка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'сумок', 'сумка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'кольца', 'кольцо', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'колец', 'кольцо', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'серег', 'серьги', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'браслеты', 'браслет', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'браслетов', 'браслет', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'игрушки', 'игрушка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'игрушку', 'игрушка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'игрушек', 'игрушка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'шкатулки', 'шкатулка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'шкатулку', 'шкатулка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'подушки', 'подушка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'подушку', 'подушка', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'одеяла', 'одеяло', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'полотенца', 'полотенце', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'скатерти', 'скатерть', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'наборы', 'набор', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'наборов', 'набор', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'чайники', 'чайник', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'чайников', 'чайник', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'свитера', 'свитер', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'свитеров', 'свитер', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'платья', 'платье', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'платьев', 'платье', 'SYNONYM', true, now(), now()),
  (gen_random_uuid()::text, 'платью', 'платье', 'SYNONYM', true, now(), now())
ON CONFLICT ("term") DO NOTHING;

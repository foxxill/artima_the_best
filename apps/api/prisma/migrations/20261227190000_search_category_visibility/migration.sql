-- Этап 1.3: скрытые категории и порядок в проекции поиска.
-- `search` не читает `catalog.Category`: активность и позиция приходят снимком
-- `SearchCategory` (см. `SearchProjection.applyCategories` и `search:rebuild`).
ALTER TABLE "search"."SearchCategory"
  ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;

# Этап 12 — `search` self-contained (11A)

**Статус:** закрыт · **Дата:** 30.11.2026 · **Основа:** `ARCHITECTURE-MVP.md`,
`docs/ROADMAP.md`, правило «модуль = будущий микросервис»

## Цель

Убрать runtime-чтение `catalog.*`, `cart.*`, `orders.*` из `search`. Владельцы данных отдают
снимок через публичные порты; `search` хранит проекции, документ, векторы и сигналы у себя.

## Что сделано

### 1. Read-model `search`

`search.ProductSearchDoc` расширен:
- карточка: `slug`, `imageCardUrls`, `imageThumbUrls`, `salesCount`;
- source-поля: `description`, `materials`, `tags`, `variants`, `categoryTitle`;
- `document`, `sourceHash`, `sourceVersion`.

Добавлены:
- `search.SearchCategory` — slug/path/name для фильтра по поддереву;
- `search.UserProductSignal` — `inCart`/`ordered` вместо чтения `cart.*`/`orders.*`.

Миграции: `20261130052535_search_self_contained`,
`20261130053646_search_category_title`; backfill категорий — одноразовое исключение.

### 2. Контракт

- `SearchProjection.apply(snapshot, { requestEmbedding })` — полный снимок товара;
- `applyCategories`, `remove`;
- `RecommendationService.replaceCartSignals` / `markOrdered`.

`apply` сам считает `document`, пишет `ProductSearchDoc` и при необходимости ставит
`EmbeddingJob` в транзакции **только внутри `search`**.

### 3. `catalog` и `orders`

- `catalog` после commit отдаёт снимки при create/update/publish/unpublish/archive/restore/
  visibility и stock-командах (`CatalogService.refreshSearch`).
- `orders` после commit вызывает `refreshSearch`, `recordInteractions('ORDER')`, `markOrdered`.
- `cart` после add/update/remove/clear/checkout-remove обновляет `replaceCartSignals`.

### 4. Воркер и backfill

- `loadSource` читает `ProductSearchDoc`;
- `saveDocAndEmbedding` пишет только если `sourceVersion` не изменился;
- skip-токены сравнивают `ProductEmbedding.sourceHash`, а не документ;
- `npm run search:rebuild` — одноразовый backfill из `catalog.*` (скрипт, не runtime);
- `seed:categories` обновляет `search.SearchCategory`.

### 5. Защита границы

- `search-schema-isolation.spec.ts` проверяет, что в runtime-коде `search` нет
  `"catalog".`, `"cart".`, `"orders".`;
- depcruise: `search` не импортирует `catalog`;
- комментарии `MVP: cross-module read` удалены.

## Проверки

- `npm run typecheck -w art-shop-backend` — зелёный;
- `npm run lint -w art-shop-backend` — зелёный;
- `npm run depcruise -w art-shop-backend` — 262 модуля, нарушений нет;
- `npm run test:unit -w art-shop-backend` — 38 файлов, 206 тестов;
- `npm run test:e2e -w art-shop-backend` — 12 файлов, 95 тестов;
- `npm run search:rebuild` — 38 категорий, 59 товаров на dev-данных.

## Ограничения и следующий шаг

- **12B:** `orders` всё ещё передаёт свой `tx` в `catalog.reserve/commit/release/restock`.
  Это остаток shared transaction; `search` в нём больше не участвует.
- Изменение категорий вне `seed`/`search:rebuild` требует отдельного вызова `applyCategories`.
- Сбой `apply` после commit логируется; reconciliation-воркер — задел.
- Web-UI новых lifecycle-кнопок не делался: API готов.

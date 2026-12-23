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
`EmbeddingJob` в транзакции **только внутри `search`**. `SearchRepository` больше не содержит
`refreshProjection` и cross-schema SQL; `sourceVersion` растёт только при изменении документа —
правка цены/остатка не инвалидирует уже идущую задачу эмбеддинга.

### 3. `catalog` и `orders`

- `catalog` получил `toSearchSnapshot` и `ProductRepository.findByIds`; `GET /api/categories`
  публикует `SearchCategory`;
- `catalog` после commit отдаёт снимки при create/update/publish/unpublish/archive/restore/
  visibility и stock-командах (`CatalogService.refreshSearch`);
- stock-команды (`reserve/commit/release/restock`) больше не пишут в `search` из чужой
  транзакции: `orders` вызывает `CatalogService.refreshSearch(productIds)` после commit;
- `orders` после commit вызывает `refreshSearch`, `recordInteractions('ORDER')`, `markOrdered`;
- `cart` после add/update/remove/clear/checkout-remove обновляет `replaceCartSignals`;
- рекомендации читают только `search.UserInteraction` и `search.UserProductSignal`.

### 4. Воркер и backfill

- `loadSource` читает `ProductSearchDoc`;
- `saveDocAndEmbedding` пишет только если `sourceVersion` не изменился;
- неудачный эмбеддинг не скрывает read-model: документ уже записан, вектора нет;
- skip-токены сравнивают `ProductEmbedding.sourceHash`, а не документ;
- `npm run search:rebuild` — одноразовый backfill из `catalog.*` (скрипт, не runtime);
- `seed:categories` обновляет `search.SearchCategory`.

### 5. Защита границы

- `search-schema-isolation.spec.ts` проверяет, что в runtime-коде `search` нет
  `"catalog".`, `"cart".`, `"orders".`;
- depcruise: `search` не импортирует `catalog`;
- комментарии `MVP: cross-module read` удалены.

## Проверки

Запускались по отдельности (`api:check` одним процессом упирался в таймаут инструмента):

- `npm run typecheck -w art-shop-backend` — зелёный;
- `npm run lint -w art-shop-backend` — зелёный;
- `npm run depcruise -w art-shop-backend` — 262 модуля, 652 зависимости, нарушений нет;
- `npm run test:unit -w art-shop-backend` — 38 файлов, 206 тестов;
- `npm run test:e2e -w art-shop-backend` — 12 файлов, 95 тестов;
- `npm run build -w art-shop-backend` — зелёный;
- `prisma validate` — схема валидна; `prisma migrate status` — БД up to date;
- `npm run search:rebuild` — 38 категорий, 59 товаров на dev-данных.

Обновлены `ARCHITECTURE-MVP.md`, `DATA-MODEL.md`, `README.md`, `CONTRIBUTING.md`,
`ROADMAP.md`, `TESTING.md`.

## Что сделать при выкатке

```powershell
npm run migrate:deploy
npm run seed:categories
npm run search:rebuild
npm run embeddings:status
```

`search:rebuild` нужен один раз после миграции: он заполняет `ProductSearchDoc` из `catalog`
и ставит задачи пересчёта векторов. Runtime-код этого не делает.

## Ограничения и следующий шаг

- **12B:** `orders` всё ещё передаёт свой `tx` в `catalog.reserve/commit/release/restock`.
  Это остаток shared transaction; `search` в нём больше не участвует.
- Изменение категорий вне `seed`/`search:rebuild` требует отдельного вызова `applyCategories`.
- Сбой `apply` после commit логируется; reconciliation-воркер — задел.
- Web-UI новых lifecycle-кнопок не делался: API готов.

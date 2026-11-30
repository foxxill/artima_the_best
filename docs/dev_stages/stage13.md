## Готово: `search` теперь self-contained (этап 12A / 11A)

### Что изменено

**1. Схема `search`**
- `ProductSearchDoc` расширен полями карточки и source-данными:
  `slug`, `description`, `materials`, `tags`, `variants`, `categoryTitle`,
  `salesCount`, `imageCardUrls`, `imageThumbUrls`, `sourceVersion`.
- Добавлены:
  - `SearchCategory` — категории для фильтра без чтения `catalog.Category`;
  - `UserProductSignal` — `inCart`/`ordered` вместо `cart.*`/`orders.*`.
- Миграции:
  - `20261130052535_search_self_contained`;
  - `20261130053646_search_category_title`.
- Backfill категорий в миграции + скрипт `npm run search:rebuild` для товаров.

**2. Публичный контракт `search`**
- `SearchProjection.apply(snapshot, { requestEmbedding })` принимает полный снимок
  `ProductSearchSnapshot` и сам считает документ/hash.
- `applyCategories`, `remove`.
- `SearchRepository` больше не содержит `refreshProjection` и cross-schema SQL.
- `sourceVersion` растёт только при изменении документа; цена/остаток не инвалидируют
  уже идущую задачу эмбеддинга.

**3. `catalog`**
- Добавлен `toSearchSnapshot` и `ProductRepository.findByIds`.
- Seller lifecycle (`create/update/publish/unpublish/archive/restore/visibility/stock`)
  обновляет `search` после commit.
- Stock-команды (`reserve/commit/release/restock`) больше не пишут в `search` из чужой
  транзакции. `orders` вызывает `CatalogService.refreshSearch(productIds)` после commit.
- `GET /api/categories` публикует `SearchCategory`.

**4. `cart` и `orders`**
- `cart` синхронизирует `UserProductSignal` после add/update/remove/clear/checkout-remove.
- `orders` вызывает `recordInteractions('ORDER')` и `markOrdered` после оплаты.
- Рекомендации читают только `search.UserInteraction` и `search.UserProductSignal`.

**5. Воркер**
- `EmbeddingWorker` читает источник из `ProductSearchDoc`, а не из `catalog`.
- `saveDocAndEmbedding` пишет документ/вектор только если `sourceVersion` не изменился.
- Неудачный эмбеддинг больше не скрывает read-model: документ уже записан, вектора нет.

**6. Защита границы**
- Добавлен `search-schema-isolation.spec.ts`: падает, если runtime-код `search`
  содержит SQL к `"catalog".`, `"cart".`, `"orders".`.
- Обновлены `ARCHITECTURE-MVP.md`, `DATA-MODEL.md`, `README.md`, `CONTRIBUTING.md`,
  `ROADMAP.md`, `TESTING.md`, `docs/dev_stages/stage12.md`.

### Проверки

Все запускались отдельно, потому что `api:check` одним процессом упёрся в таймаут инструмента:

- `typecheck` — зелёный;
- `lint` — зелёный;
- `depcruise` — **262 модуля, 652 зависимости, нарушений нет**;
- `test:unit` — **38 файлов, 206 тестов**;
- `test:e2e` — **12 файлов, 95 тестов**;
- `build` — зелёный;
- `prisma validate` — схема валидна;
- `prisma migrate status` — БД up to date;
- `npm run search:rebuild` на dev-данных — **38 категорий, 59 товаров**.

### Что сделать при выкатке

```powershell
npm run migrate:deploy
npm run seed:categories
npm run search:rebuild
npm run embeddings:status
```

`search:rebuild` нужен один раз после миграции: он заполняет `ProductSearchDoc`
из `catalog` и ставит задачи пересчёта векторов. Runtime-код этого не делает.

### Остаток долга

`orders` всё ещё передаёт свой `tx` в `catalog.reserve/commit/release/restock` — это
задача **12B**. `search` в этой транзакции больше не участвует.
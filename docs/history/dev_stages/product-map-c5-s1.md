# Программа продуктовой карты · цикл 5 · этап 5.1: гибридный поиск и чипы атрибутов

**Дата:** 2026-12-29.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.7.1.
**Статус:** закрыт — запрос нормализуется (транслит, синонимы, опечатки через `pg_trgm`),
определяется намерение и чипы атрибутов по живому словарю; выдача — гибрид FTS + вектор
через RRF с фолбэком на FTS; рядом с товарами секции «Бренды» и «Подборки и материалы»;
`GET /api/search/suggest` и `GET /api/search/meta`; web показывает редактируемые чипы,
секции и автодополнение строки поиска.

## 1. Что сделано

### 1.1 Данные (схема `ai`)

- Миграция `ai_search_queries`: схема `ai`, enum'ы `SearchIntent` (`PRODUCT|BRAND|MATERIAL|GIFT|INFO`),
  `SynonymKind` (`SYNONYM|TRANSLIT|TYPO`), `SearchFeedbackVerdict` (`USEFUL|NOT_RELEVANT`);
  таблицы `SearchQuery` (нормализованный запрос, намерение, JSON-чипы, уверенность, `expiresAt`),
  `SearchSynonym` (термин → канонический, `term` уникален), `SearchFeedback` (`AI-F10`, API — этап 5.3);
  CHECK `SearchQuery_confidence_chk` (0…1), `SearchSynonym_term_chk`, `SearchFeedback_query_chk`;
  расширение `pg_trgm`; начальный словарь синонимов и транслитерации (`ST-17`, ~190 строк).
- Миграция `search_doc_attributes`: `search.ProductSearchDoc.attributes` (JSONB, GIN-индекс) —
  значения словаря характеристик для фильтра `attr[...]` в поиске.
- `catalog.prisma`: объявлен индекс `Product_reviewState_submittedAt_idx` (создан миграцией
  `moderation_queue`, но не был объявлен — дрейф `migrate dev`).

### 1.2 API

- **Домен** `search/domain`: `query-normalization.ts` (`normalizeQuery`, транслит латиницы,
  `applySynonyms`, `stemWord`, `tokenize`), `search-intent.ts` (`detectIntent`), `attribute-extraction.ts`
  (`extractQuery`, `parsePriceConstraint`, `collectMaterialWords`, `optionMatchConfidence`),
  `rrf.ts` (`mergeHybridResults`, `RRF_K = 60`).
- **`SearchService`**: разбор запроса (нормализация → синонимы → транслит → синонимы → опечатки
  `pg_trgm`), намерение, чипы (цена, категория, атрибуты), гибрид FTS + вектор через RRF,
  фолбэк на FTS (`degraded: true`), секции «Бренды / Подборки и материалы», сохранение разбора
  в `ai.SearchQuery` с TTL; `getMeta`, `suggest`.
- **API**: `GET /api/search` расширен (`attr[...]`, `skip`, `img` зарезервирован; ответ
  `{ items, degraded, meta, sections }`), новые `GET /api/search/suggest` и `GET /api/search/meta`.
- **Репозиторий**: `findSynonyms`, `findTrigramSynonyms` (`pg_trgm`), `saveSearchQuery`,
  `findPopularQueries`, `findSuggestCategories`, `deleteExpiredSearchQueries`; фильтр
  `attributes` в `searchByVector`/`searchByText`/`findSimilar` (`jsonb ?| ARRAY[...]`).
- **Проекция**: `ProductSearchSnapshot.attributes`; `catalog` отдаёт значения словаря
  (`toSearchAttributes`) в `refreshSearch` и `applySearch`.
- **Kernel-порты**: `SearchTaxonomyPort` (`catalog.SearchTaxonomyService` в `CatalogPortsModule`),
  `CollectionSearchPort` (`editorial.CollectionSearchService` в `EditorialPortsModule`) — без
  циклов `catalog → search` и `editorial → catalog → search`.
- **`shops`**: `BrandDirectoryService.searchBrands` — бренды для секции и подсказок.
- **`SearchMaintenanceWorker`**: удаляет истёкшие `ai.SearchQuery`.
- **Конфиг**: `AI_SEARCH_QUERY_TTL_DAYS` (30), `AI_SEARCH_TYPO_THRESHOLD` (0.4).

### 1.3 Web

- `api/search.ts` + `search-types.ts`: `attr[...]`, `skip`, `getSearchMeta`, `getSearchSuggest`,
  типы `SearchMeta`/`SearchChip`/`SearchSections`/`SearchSuggestResponse`.
- `SearchPage`: чипы «AI понял так» со снятием одним касанием (`?skip=`), подсказка ослабления
  при нулевой выдаче, секции «Бренды» и «Подборки и материалы».
- `SearchSuggest.tsx` (`SearchBox`): автодополнение строки поиска в шапке — комбобокс с
  задержкой 200 мс, стрелками, `Enter`/`Escape`, закрытием по клику вне поля.

## 2. Файлы

Созданы:

- `apps/api/prisma/schema/ai.prisma`, миграции `20261229084124_ai_search_queries`,
  `20261229084821_search_doc_attributes`;
- `apps/api/src/shared/kernel/catalog/search-taxonomy.port.ts`,
  `apps/api/src/shared/kernel/editorial/collection-search.port.ts`;
- `apps/api/src/modules/catalog/application/search-taxonomy.service.ts`,
  `apps/api/src/modules/editorial/application/collection-search.service.ts`;
- `apps/api/src/modules/search/domain/{query-normalization,search-intent,attribute-extraction,rrf}.ts`
  (+ `*.spec.ts`);
- `apps/api/test/integration/search-golden.integration-spec.ts`;
- `apps/web/src/features/search/SearchSuggest.tsx`;
- `docs/history/dev_stages/product-map-c5-s1.md` (этот отчёт).

Изменены: `apps/api/prisma/schema/{base,catalog,search}.prisma`; `search/{index.ts,search.module.ts}`,
`search/application/{search.service.ts,search.service.spec.ts,search-maintenance.worker.ts,
search-maintenance.worker.spec.ts,dto/search.query.ts}`, `search/domain/{search-result.entity.ts,
search.repository.ts,product-search-snapshot.ts}`, `search/infrastructure/prisma-search.repository.ts`,
`search/presentation/search.controller.ts`; `catalog/{catalog.module.ts,catalog-ports.module.ts}`,
`catalog/application/{catalog.service.ts,seller-catalog.service.ts,product-search-snapshot.ts}`;
`editorial/editorial-ports.module.ts`; `shops/{index.ts,application/brand-directory.service.ts}`;
`shared/kernel/config/index.ts`; `apps/api/.env.example`; `apps/api/test/e2e/search.e2e-spec.ts`,
`apps/api/test/integration/search.integration-spec.ts`;
`apps/web/src/api/{search.ts,search-types.ts,search.test.ts}`,
`apps/web/src/features/search/{queries.ts,SearchPage.tsx,SearchPage.test.tsx}`,
`apps/web/src/app/{AppLayout.tsx,AppLayout.a11y.test.tsx}`;
документация: `docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`,
`docs/STATUS.md`, `docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`,
`.cline/skills/artima-development/references/artima-repo-facts.md`.

## 3. Решения

- **Схема `ai` отдельная от `search`.** Разбор запроса, словарь синонимов и обратная связь —
  данные AI-слоя, а не поисковой проекции; `search` владеет обеими схемами (модуль один),
  поэтому новых модулей и портов между ними не понадобилось.
- **Фильтр `attr[...]` в поиске — по проекции `ProductSearchDoc.attributes`.** `search` не
  читает `catalog.ProductAttribute` (правило изоляции схем); `catalog` отдаёт значения словаря
  снимком (`toSearchAttributes`), как уже делает для документа и вариантов.
- **RRF вместо «сначала без вектора».** Гибрид складывает ранги FTS и вектора (`k = 60`):
  товар, найденный обоими способами, выше товара из одного списка; `score` элемента — RRF-оценка.
  Товары без вектора по-прежнему находятся через FTS.
- **Чипы редактируются через `skip` и явные параметры.** `skip` снимает чип (`category`, `price`
  или код определения), `attr[<код>]`/`category`/цена перекрывают извлечённое; `meta.chips`
  показывает то, что понял AI. `img` принят в схеме как зарезервированный под этап 5.2.
- **Транслит не трогает слова с цифрами.** «ceramika» → «керамика», но «E2E»/«3D» остаются
  как есть — иначе латинские аббревиатуры превращались бы в кириллицу.
- **Категория выбирается по первому слову запроса.** «чашка керамическая» — это «Чашки», а не
  «Керамика»: главное слово обычно первое; при равной позиции выигрывает более длинное название.
- **Стемминг с окончаниями `-ия/-ие/-ий/-ием`.** Без них «украшение» и «украшения» давали
  разные основы и категория не находилась.
- **Порты вместо импорта `catalog`/`editorial`.** `search` уже импортируется `catalog`, а
  `editorial` читает `catalog` — прямые импорты дали бы циклы; словарь и подборки приходят
  через `SearchTaxonomyPort` и `CollectionSearchPort`.
- **Дрейф `Product_reviewState_submittedAt_idx`.** Индекс создан миграцией `moderation_queue`,
  но не был объявлен в схеме; объявлен в `catalog.prisma`, чтобы `migrate dev` не пытался его удалить.

## 4. Заглушки

- `ST-17` (синонимы и транслитерация): словарь в БД, начальный набор заводит миграция
  `ai_search_queries` (~190 терминов: транслит, синонимы, словоформы); админки словаря нет —
  расширяется редактором/миграцией. Условие замены — расширение редактором (план §3.2).
- `ST-11` (качество поиска): golden set — 55 запросов на фикстурах интеграционного теста;
  реальные запросы и метрики — этап 5.3.
- Диверсификация выдачи (`AI-F20`, §6.3) — этап 5.3; в 5.1 не реализована.
- `SearchFeedback` (`AI-F10`) — таблица создана, `POST /api/search/feedback` — этап 5.3.
- Визуальный поиск (`AI-F05`) — этап 5.2; параметр `img` зарезервирован и не используется.

## 5. Проверки

- `npm run prisma:validate` — схема валидна; миграции `ai_search_queries` и
  `search_doc_attributes` применены (`prisma migrate dev`), БД в синхроне со схемой.
- `npm run test:unit -w art-shop-backend -- src/modules/search` — 12 файлов / 73 теста зелёные
  (включая `query-normalization.spec.ts`, `search-intent.spec.ts`, `attribute-extraction.spec.ts`,
  `rrf.spec.ts`, обновлённые `search.service.spec.ts` и `search-maintenance.worker.spec.ts`).
- `npm run test:e2e -w art-shop-backend -- test/integration/search-golden.integration-spec.ts
  test/integration/search.integration-spec.ts test/e2e/search.e2e-spec.ts` — 3 файла / 20 тестов
  зелёные (golden set 55 запросов, включая «ceramika» → «керамика»; фолбэк на FTS при
  выключенном провайдере; `meta`, `suggest`, `attr[...]`, `skip`).
- `npm run web:check` — зелёный: eslint, tsc, vitest 106 файлов / 507 тестов (включая
  `SearchPage.test.tsx` — 5, `search.test.ts` — 6, `AppLayout.a11y.test.tsx` — 4).
- `npm run api:check` — зелёный: eslint, depcruise (628 модулей, нарушений нет), tsc (+ test
  tsconfig), unit 111 файлов / 1056 тестов, e2e/integration 59 файлов / 405 тестов (включая
  `search-golden.integration-spec.ts` — 7, `search.e2e-spec.ts` — 4).

## 6. Ограничения и риски

- Диверсификация (`AI-F20`) и обратная связь (`AI-F10`) — этап 5.3; сейчас выдача ранжируется
  только RRF без квот по брендам.
- Словарь синонимов — начальный набор (`ST-17`): редкие слова и опечатки вне словаря не
  исправляются; порог триграмм `AI_SEARCH_TYPO_THRESHOLD` может требовать подстройки на живых данных.
- `ProductSearchDoc.attributes` заполняется при обновлении проекции (`refreshSearch`,
  `applySearch`); существующие документы получат значения после `npm run search:rebuild` или
  ближайшей правки товара — до этого фильтр `attr[...]` в поиске их не найдёт.
- `pg_trgm` создаётся миграцией: на управляемом Postgres расширение должно быть доступно
  (contrib-набор); при недоступности миграция упадёт на `CREATE EXTENSION`.
- Автодополнение в шапке — комбобокс без виртуального списка: при большом числе подсказок
  показываются первые 10.
- Ручной сценарий `DEMO.md` для поиска не обновлялся: приёмка — через тесты и `DEMO.md` §8.

## 7. Следующий шаг

Цикл 5 «ARTIMA AI» — этап 5.2 «Visual search и похожие» (`AI-F05`, `AI-F06`, `AI-03`, `AI-04`,
`PDP-15`).

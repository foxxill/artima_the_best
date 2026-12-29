# Программа продуктовой карты · цикл 5 · этап 5.3: fair exposure, обратная связь, консоль качества

**Дата:** 2026-12-29.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.7.3.
**Статус:** закрыт — выдача поиска диверсифицируется по брендам (≤2 подряд, ≤4 в топ-24) и
отдаёт квоту 15–20 % позиций новым брендам; оценка «полезно / не то» уходит в консоль
качества; консоль считает метрики §6.5, хранит срезы с `NDCG@10` на golden set и правит
словарь синонимов.

## 1. Что сделано

### 1.1 Данные (схема `ai`)

- Миграция `ai_quality_privacy`: `ai.SearchQuery` дополнен `userId` (владелец истории AI,
  этап 5.4), `resultCount` и `shownShopIds` (итог выдачи для метрик), CHECK
  `SearchQuery_result_chk`; таблицы `ai.SearchQualitySnapshot` (срез качества за период,
  уникальность `periodStart`/`periodEnd`, CHECK периода, долей и счётчиков) и
  `ai.SearchGoldenQuery` (golden set: `query` уникален, `expectedIds` — разметка, CHECK
  непустого запроса); `identity.Account.aiTrainingOptIn` (этап 5.4).

### 1.2 API

- **Fair exposure** (`CAT-07`, `AI-F20`, §6.3): домен `search/domain/fair-exposure.ts`
  (`applyFairExposure`) применяется в `SearchService.searchProducts` после гибридного
  ранжирования: не больше 2 товаров бренда подряд и 4 в топ-24 (лишнее — в хвост, ограничения
  мягкие), квота `ceil(0.15 × 24) = 4` позиции новым брендам (одобрены за 90 дней, id даёт
  `BrandDirectoryService.listNewBrandIds`), поиск по названию бренда (`intent = BRAND`)
  ограничения не применяет; режим наличия не штрафуется, продвижение на органику не влияет.
- **`POST /api/search/feedback`** (`AI-F10`): `{ queryId?, query, verdict, reason?, productId? }`
  → `201 { id }`; доступен гостю (`OptionalAuthGuard`), вошедшему пишется `userId`;
  `GET /api/search` теперь отдаёт `queryId` и пишет `resultCount`/`shownShopIds` в `ai.SearchQuery`.
- **Консоль качества** (`ADM-33`, `AI-A04`, роли `ADMIN`/`EDITOR`, 2FA):
  `GET /api/admin/search-quality?days=1…90` (метрики периода, последний срез, golden set),
  `POST /api/admin/search-quality/snapshots` (срез с `NDCG@10` по golden set, поиск без записи
  запросов), `GET/PUT /api/admin/search-quality/golden` (разметка golden set),
  `GET/PUT /api/admin/search-quality/synonyms` (словарь `ST-17`, термины нормализуются).
- **Домен**: `ndcg.ts` (`ndcgAtK`, `averageNdcg`), `search-quality.ts` (`share`,
  `concentrationShare`, `buildBrandShares`, `newBrandShare`), `search-quality.entity.ts`.
- **Сервис**: `SearchQualityService` (метрики, срезы, golden set, синонимы, обратная связь);
  `SearchService.recordQuery` пишет итог выдачи и TTL по владельцу.
- **Репозиторий**: `recordQueryResults`, `saveSearchFeedback`, `findSearchQualityMetrics`,
  `saveQualitySnapshot`, `findLatestQualitySnapshot`, `findGoldenQueries`,
  `upsertGoldenQueries`, `findAllSynonyms`, `upsertSynonyms`; `saveSearchQuery` возвращает id.

### 1.3 Web

- `api/search.ts` + `search-types.ts`: `sendSearchFeedback`, типы метрик, среза, golden set и
  словаря; `api/search-quality.ts`: `getSearchQuality`, `createSearchQualitySnapshot`,
  `listGoldenQueries`, `putGoldenQueries`, `listSearchSynonyms`, `putSearchSynonyms`.
- `SearchFeedback` на `/search`: «Выдача полезной?» — «Полезно» / «Не то» с причиной.
- `/admin/search-quality` (`SearchQualityPage`): метрики за 7/30/90 дней, топ-запросы,
  распределение показов по брендам, причины «не то», golden set с разметкой товаров через
  поиск, «Зафиксировать срез» с `NDCG@10`, словарь синонимов; вкладка в `AdminLayout`.

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261229104509_ai_quality_privacy/migration.sql`;
- `apps/api/src/modules/search/domain/{fair-exposure,ndcg,search-quality,search-quality.entity}.ts`
  (+ `fair-exposure.spec.ts`, `ndcg.spec.ts`, `search-quality.spec.ts`);
- `apps/api/src/modules/search/application/search-quality.service.ts` (+ `.spec.ts`),
  `application/dto/search-quality.dto.ts`;
- `apps/api/src/modules/search/presentation/admin-search-quality.controller.ts`;
- `apps/api/test/e2e/search-feedback.e2e-spec.ts`,
  `apps/api/test/integration/search-quality.integration-spec.ts`;
- `apps/web/src/api/search-quality.ts`, `features/search/SearchFeedback.tsx`,
  `features/admin/SearchQualityPage.tsx` (+ `.test.tsx`);
- `docs/history/dev_stages/product-map-c5-s3.md` (этот отчёт).

Изменены: `apps/api/prisma/schema/{ai,identity}.prisma`;
`search/{index.ts,search.module.ts,application/search.service.ts,application/search.service.spec.ts,
application/visual-search.service.ts,application/visual-search.service.spec.ts,
domain/search.repository.ts,domain/search-result.entity.ts,
infrastructure/prisma-search.repository.ts,presentation/search.controller.ts}`;
`shops/application/brand-directory.service.ts`; `shared/kernel/config/index.ts`;
`apps/api/.env.example`; `apps/web/src/api/{search.ts,search-types.ts,search.test.ts}`,
`apps/web/src/app/App.tsx`, `apps/web/src/features/admin/AdminLayout.tsx`,
`apps/web/src/features/search/{SearchPage.tsx,SearchPage.test.tsx}`;
документация: `docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`,
`docs/TESTING.md`, `docs/DEMO.md`, `apps/web/README.md`, `docs/STATUS.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`,
`.cline/skills/artima-development/references/artima-repo-facts.md`.

## 3. Решения

- **Диверсификация — мягкие ограничения.** Если альтернатив в выдаче нет (короткий список или
  один бренд), окно добирается отложенными товарами: страница не становится короче, а правило
  «≤2 подряд / ≤4 в топ-24» действует, пока есть кого поставить выше. Квота новых брендов
  поднимает только товары, уже прошедшие порог релевантности (они есть в выдаче).
- **Метрики — из `ai.SearchQuery`.** Вместо отдельной таблицы показов `SearchQuery` хранит
  `resultCount` и `shownShopIds` (уникальные бренды выдачи): zero-result rate и распределение
  показов считаются без новых сущностей и без чтения чужих схем.
- **NDCG — на срезе, а не на каждом GET.** `GET /api/admin/search-quality` отдаёт живые метрики
  и последний срез; `NDCG@10` считается при фиксации среза (`POST …/snapshots`) прогоном
  golden set через `SearchService` с `record: false`, чтобы оценка не портила метрики.
- **Порог NDCG — в `PlatformSetting`** (`search_ndcg_threshold`, 0.7): меняется без релиза, как
  `similar_threshold`.
- **Роли консоли — `ADMIN` и `EDITOR`** (матрица §8.3 `ADM-33`: супер-админ и локализация
  «синонимы»); модератор получает `403 ROLE_REQUIRED`.

## 4. Заглушки

- `ST-11` (golden set): разметка ограничена фикстурами и ручным вводом в консоли; готового
  набора 300–500 запросов по всем категориям нет. Условие замены — наполнение golden set
  куратором и командой поиска (этап 15.4 / пилот).
- `D-15` (сроки и согласие): TTL истории вошедшего 180 дней (`AI_HISTORY_TTL_DAYS`), opt-in
  обучения по умолчанию выключен (`AI_TRAINING_OPT_IN_DEFAULT`) — гипотеза до юридического
  решения; этап 5.4.
- Слоты «Продвижение» (`CAT-09`, P2) не реализованы: органика продвижением не затронута.

## 5. Проверки

- `npm run prisma:validate` — схема валидна; миграция `ai_quality_privacy` применена к
  `art_shop` (`prisma migrate deploy`) и к `art_shop_test` (globalSetup e2e).
- `npm run test:unit -w art-shop-backend -- src/modules/search` — 21 файл / 130 тестов зелёные
  (включая `fair-exposure.spec.ts` — 7, `ndcg.spec.ts` — 6, `search-quality.spec.ts` — 5,
  `search-quality.service.spec.ts` — 8).
- `npm run test:e2e -w art-shop-backend -- test/e2e/search-feedback.e2e-spec.ts` — 6 тестов
  зелёные; `test/integration/search-quality.integration-spec.ts` — 3 теста зелёные.
- `npm run web:check` — зелёный: eslint, tsc, vitest (включая `SearchQualityPage.test.tsx` — 4,
  `SearchPage.test.tsx` — 9, `search.test.ts` — 9).
- `npm run api:check` — зелёный (eslint, depcruise, tsc, unit, e2e/integration).

## 6. Ограничения и риски

- Квота новых брендов считается по `Shop.approvedAt` (90 дней): у брендов без даты допуска
  (старые записи) квота не применяется.
- Распределение показов — по уникальным брендам выдачи (`shownShopIds`), а не по числу
  показов каждого товара: для аудита концентрации этого достаточно, для CTR — нет.
- `NDCG@10` считается по текущей выдаче без AI-ключей (FTS) — на стенде с `AI_*` значение
  будет другим; сравнивать срезы нужно в одинаковой конфигурации.
- Ручной сценарий `DEMO.md` §8.24 добавлен; визуальная проверка консоли — на стенде.

## 7. Следующий шаг

Цикл 5 «ARTIMA AI» — этап 5.4 «Приватность AI и история» (`AI-F17`, `ACC-22`, §6.4).

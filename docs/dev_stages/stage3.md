Этап 3 закрыт: векторы считаются, хранятся и пересчитываются по `sourceHash`; поиск и «похожие» —
этап 4. Проверено на живой БД и реальном AITunnel: **133 unit**, **51 e2e/integration**,
9 демо-товаров получили векторы, правка цены не потратила ни одного токена.

## Что создано

```
apps/api/prisma/schema/search.prisma
apps/api/prisma/migrations/20261125092319_search_embeddings/migration.sql
apps/api/src/modules/search/
  search.module.ts  index.ts
  domain/document-source.ts
  domain/build-document.ts            + spec
  domain/source-hash.ts               + spec
  domain/embedding-job.entity.ts      + spec
  domain/ports/embedding-provider.port.ts
  domain/search.repository.ts
  application/embedding-queue.ts
  application/search-projection.ts
  application/embedding.worker.ts
  infrastructure/ai-tunnel-embedding.provider.ts  + spec
  infrastructure/prisma-search.repository.ts
  infrastructure/search-schema.guard.ts
apps/api/src/shared/kernel/persistence/{transaction.ts,unit-of-work.ts}
apps/api/src/shared/database/prisma-unit-of-work.ts
apps/api/scripts/embeddings-backfill.mjs
apps/api/scripts/embeddings-status.mjs
apps/api/test/support/fake-embedding-provider.ts
apps/api/test/integration/embeddings.integration-spec.ts
docs/dev_stages/stage3.md
```

Правки: `config` (`EMBEDDING_DIMENSIONS`, `EMBEDDING_WORKER_ENABLED`, `isEmbeddingConfigured`),
`prisma.module` (`UnitOfWork`), `app.module` (`SearchModule`), `catalog` (репозитории принимают
`tx`, `syncVariants`, `setPriceFrom`, `SellerCatalogService`), `PATCH /api/seller/products/:id`
(варианты), `test/env.ts` (AI выключен в тестах), `.env.example`, README, `ARCHITECTURE-MVP.md`.

## DoD

| Требование | Результат |
|---|---|
| Публикация → вектор ≤ 5 с | ✅ `embeddings:backfill` поставил 9 задач, через 10 с: 9 `DONE`, 9 векторов `vector(2048)` |
| Правка цены не вызывает модель | ✅ воркер не зовёт провайдера, `ProductEmbedding."updatedAt"` и `sourceHash` не изменились; в БД обновились `Product.priceFromMinor` и `ProductSearchDoc."priceFromMinor"` (190000 → 191000, затем возврат) |
| Повторный пересчёт не тратит токены | ✅ интеграционный тест: повторный `enqueue` + `runOnce` → `DONE`, вызовов провайдера 0 |
| `FAILED` виден | ✅ 5-я неудачная попытка → `FAILED` + `lastError`; `embeddings:status` печатает счётчики и последние ошибки |
| Без AI приложение живёт | ✅ приложение стартует без `AI_*`, воркер пишет `warn`, задачи остаются `PENDING`; в тестах `AI_*` удалены |

## Решения, принятые при реализации

1. **`vector(2048)`, а не 1536/1024.** Спайк S1 на живом ключе: `embed-5-fast` вернул 3/3 вектора
   по **2048** измерений (54 токена, `cost` 0.000864). Документ обновлён в §1/§6.6/§12.1.
   **Позже, на этапе 4:** модель принимает `dimensions`, размерность снижена до 1024
   (миграция `embeddings_1024`); S1 остаётся историческим замером длины по умолчанию.
2. **Задача ставится в одной транзакции с товаром.** `UnitOfWork` в `shared/kernel`, транзакция
   передаётся непрозрачным `DbTransaction`: Prisma в `domain`/`application` не проникает
   (depcruise), приведение к `Prisma.TransactionClient` — только в `infrastructure`.
   Публикация, правка и остаток идут через `uow.run`; `enqueue` и `refresh` получают тот же `tx`.
3. **`refreshProjection` сделан в этапе 3.** Без него поиск на этапе 4 показывал бы старую цену
   и проданный товар. Обновляет только проекцию, `sourceHash` не трогает, модель не вызывает.
4. **Документ без цены, остатка и картинок.** В него входят название, категорийный путь (имена
   через рекурсивный CTE), материалы, теги, описание, названия и `attributes` активных вариантов.
   Правка цены/остатка/`isDefault`/`leadTimeDays`/галереи задачу не создаёт.
5. **`search` читает `catalog.*` напрямую** — санкционированное отступление §4 (помечено
   `// MVP: cross-module read`). `catalog` при этом зависит от `search` только через `index.ts`
   (`EmbeddingQueue`, `SearchProjection`), цикла модулей нет.
6. **Вектор пишется сырым SQL** (`$1::vector`): Prisma не принимает `vector` в параметрах.
   Размерность колонки сверяется с конфигом на старте через `atttypmod` — расхождение роняет
   приложение (`EMBEDDING_DIMENSIONS_MISMATCH`), а не пишет битые векторы.
7. **Воркер в процессе API** (`SKIP LOCKED`, пачка 5, интервал 2 с, `concurrency = 1`, backoff
   `30s·2^attempts`, 5 попыток). `runOnce()` публичный: тесты не ждут таймер, `unref()` не держит
   процесс. `EMBEDDING_WORKER_ENABLED=false` выключает воркер на лишних инстансах.
8. **Backfill не считает хеши сам**: ставит задачи всем опубликованным идемпотентным `upsert`,
   а воркер сравнивает `sourceHash` и не зовёт модель, если документ не менялся.
9. **`PATCH` принимает `variants`.** Полная замена активного набора: существующие обновляются,
   новые создаются, отсутствующие деактивируются (на них ссылаются резервы и движения). Остаток
   меняется через `StockRepository` (с `StockMovement`), цена пересчитывает `Product.priceFromMinor`.
   Это закрывает дыру «цену нельзя исправить» и делает пункт DoD проверяемым через API.
10. **Тесты не ходят в сеть.** `test/env.ts` удаляет `AI_API_KEY`/`AI_BASE_URL` (в `.env` лежит
    настоящий ключ) и ставит `EMBEDDING_WORKER_ENABLED=false`; провайдер подменяется
    `FakeEmbeddingProvider` (нормированный sha256-вектор, управляемые сбои и размерность).

## Ограничения этапа

- Нет `GET /api/search`, `/api/products/:id/similar`, `/api/recommendations` — это этап 4 (поиск)
  и 7 (рекомендации). Векторы пока только пишутся.
- HNSW не создаётся: до 5–10k товаров точный перебор быстрее и честнее по recall (§7.5).
  Для `vector(2048)` HNSW в pgvector недоступен (лимит 2000). На этапе 4 размерность снижена
  до 1024 — HNSW стал технически возможен, но до 5–10k товаров оставлен точный перебор.
- `UserInteraction` и сигналы не созданы: появятся на этапе 7, схема §6.6 обновлена пометкой.
- Воркер живёт в процессе API: при нескольких инстансах нужен либо один «воркерный», либо
  `SKIP LOCKED` уже даёт безопасность, но каждый инстанс тратит свои лимиты провайдера.
- Backfill ставит задачи всем опубликованным, включая неизменённые: это дешёвые `UPDATE`
  и ноль токенов, но при десятках тысяч товаров стоит ограничить выборку по `ProductEmbedding`.
- В UI правки товара нет: `PATCH variants` доступен только через API, форма редактирования —
  отдельный подэтап.
- `PATCH variants` не меняет `slug` и не удаляет варианты физически (только `isActive = false`):
  история движений и резервов сохраняется.

## Проверки

| Проверка | Результат |
|---|---|
| `npm run api:check` | ✅ lint + depcruise (**180 модулей**, 0 нарушений) + `tsc` (src/test) + **133 unit** + **51 e2e/integration** |
| `npm run api:build` | ✅ Prisma generate + `tsc` |
| Миграция | ✅ `20261125092319_search_embeddings`, колонка `vector(2048)`, `atttypmod = 2048` |
| Живой прогон | ✅ `backfill` → 9 задач → 9 `DONE`, 9 документов и векторов; `EmbeddingWorker: воркер запущен`, `SearchSchemaGuard: vector(2048) совпадает с конфигом` |
| Живая правка цены | ✅ `PATCH` 200, `Product.priceFromMinor` и проекция обновились, вектор и задача не изменились, токены не потрачены |

## Как пользоваться

```powershell
npm run dev                    # API + web; воркер стартует, если AI_* заданы
npm run embeddings:backfill    # задачи всем опубликованным товарам
npm run embeddings:status      # docs/vectors и статусы задач
```

Проверка контракта:

```bash
PATCH /api/seller/products/:id
{ "variants": [{ "id": "<uuid>", "title": "Серый XL", "priceMinor": 500000, "stockQty": 2,
                 "attributes": { "цвет": "серый" } }] }
→ 200 { ..., "priceFromMinor": 500000, "variants": [...] }
```

## Дальше — этап 4 «Поиск и похожие»

Эмбеддинг запроса тем же провайдером, выдача по косинусу с фильтрами (категория, цена, наличие),
порог близости 0.75 → `PlatformSetting`, деградация до `to_tsvector('russian', document)` при
недоступном AI с флагом `degraded`, эндпоинты `GET /api/search`, `GET /api/products/:id/similar`,
веб-страница поиска и блок «похожие» в карточке.

Этап 4 выполнен: стартовый порог 0.75 на живых векторах отсекал всё, seed снижен до `0.55`
(`docs/dev_stages/stage4.md`).

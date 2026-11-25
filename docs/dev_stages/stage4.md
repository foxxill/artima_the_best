Этап 4 закрыт: поиск по каталогу и блок «похожие» работают на реальных векторах, без AI
деградируют до FTS с флагом `degraded`, порог близости живёт в БД. Проверено на живой БД и
AITunnel: **148 unit**, **60 e2e/integration**, **16 web**, `lint`/`depcruise`/`typecheck`/`build`
зелёные.

## Что создано

```
apps/api/prisma/schema/platform.prisma
apps/api/prisma/migrations/20261125135131_platform_settings_and_fts/migration.sql
apps/api/prisma/migrations/20261125161000_tune_similar_threshold/migration.sql
apps/api/src/modules/platform/
  platform.module.ts  index.ts
  domain/platform-setting.repository.ts
  application/platform-settings.service.ts        + spec
  infrastructure/prisma-platform-setting.repository.ts
apps/api/src/modules/search/
  domain/search-result.entity.ts                  (SearchRow, фильтры, SearchItem)
  domain/search.repository.ts                     (+vector/text/similar/category/productExists)
  application/search.service.ts                   + spec
  application/dto/search.query.ts
  presentation/search.controller.ts
  infrastructure/prisma-search.repository.ts      (+4 SQL)
  infrastructure/ai-tunnel-embedding.provider.ts  (+timeoutMs)
  domain/ports/embedding-provider.port.ts         (+EmbedOptions)
  search.module.ts  index.ts
apps/api/test/integration/search.integration-spec.ts
apps/api/test/e2e/search.e2e-spec.ts
apps/api/test/support/fake-embedding-provider.ts  (+nextVector)
apps/api/test/global-setup.ts                     (очистка search-таблиц)
apps/web/src/api/search.ts  + search.test.ts
apps/web/src/api/search-types.ts
apps/web/src/features/search/queries.ts
apps/web/src/features/catalog/CatalogPage.tsx      + CatalogPage.test.tsx
apps/web/src/features/catalog/ProductGrid.tsx      (минимальный ProductGridItem)
apps/web/src/features/product/ProductPage.tsx
apps/web/src/app/AppLayout.tsx
docs/dev_stages/stage4.md
```

Правки: `catalog.e2e-spec.ts` и `media.e2e-spec.ts` (чистят задачи/документы/векторы после себя —
иначе задачи прошлых прогонов занимают пачку воркера), `test/setup.ts` веба (явный `cleanup`
RTL при `globals: false`), README, `ARCHITECTURE-MVP.md`.

## Схема и миграции

- `platform.PlatformSetting(key, value jsonb, updatedAt)`; seed `similar_threshold = 0.75`,
  затем `20261125161000` снижает до `0.55` по результатам живого замера.
- `20261125173824_embeddings_1024` переводит `ProductEmbedding.embedding` с `vector(2048)`
  на `vector(1024)`: старые векторы удаляются, колонка меняет тип, всем опубликованным
  товарам идемпотентно ставится `PENDING`; воркер пересчитывает их при старте API.
  `sourceHash` теперь включает размерность, поэтому пропуска уже посчитанных векторов нет.
  Unit-тест `hashDocument` отдельно проверяет, что 2048 и 1024 дают разные хеши.
- GIN-индекс на выражении:
  ```sql
  CREATE INDEX "ProductSearchDoc_document_fts_idx"
      ON "search"."ProductSearchDoc"
      USING GIN (to_tsvector('russian', "document"));
  ```
  Prisma не знает про expression-index, поэтому миграция создана `--create-only` и дописана
  вручную; повторные `migrate` индекс не удаляют.

## Контракт

```http
GET /api/search?q=плед&category=pledy&minPriceMinor=0&maxPriceMinor=500000&inStock=true&limit=20
200 { "items": [ { "id","slug","title","priceFromMinor","shopId","shopSlug","shopName",
                   "imageUrls","publishedAt","score" } ],
      "degraded": false }
400 VALIDATION_ERROR      # пустой q
404 CATEGORY_NOT_FOUND    # неизвестный slug категории
422 VALIDATION_ERROR      # minPriceMinor > maxPriceMinor, q > 200 символов

GET /api/products/:productId/similar?limit=6
200 { "items": [ ...тот же элемент... ] }
404 PRODUCT_NOT_FOUND
```

- без авторизации; только витринные мастерские (`ACTIVE`, не скрытые), `isPublished`,
  `NOT isHidden`, опционально `inStock`;
- `degraded: true` — вектор запроса не получен (нет ключа, сеть, таймаут 5 с, неверная
  размерность), выдача построена по словам;
- `score` — косинус в обычном режиме и `ts_rank_cd` в деградации; UI score не показывает,
  потому что шкалы несравнимы;
- у товара нет вектора: в векторной выдаче его нет, в листинге каталога он остаётся;
  `similar` для такого товара отдаёт пустой список, а не `404` (товар существует);
- пагинации нет: top-N по близости (`limit ≤ 48`, дефолт 24); `similar` — до 24, дефолт 6.

## Решения и почему так

1. **FTS на выражении, а не колонка `tsv`.** Индекс создаётся одной строкой в миграции, триггер
   и вторая запись документа не нужны. Запрос повторяет выражение символ-в-символ, иначе индекс
   не применится.
2. **`search` не импортирует `catalog`** — иначе цикл (`catalog → search` уже есть). Slug, картинки
   и slug-path категории читаются JOIN-ом к `catalog.*` (разрешённое отступление §4), мастерские —
   через `ShopsService.listActiveShopIds`/`getShopsByIds`.
3. **Категория — JOIN по `catalog.Category.path`**, а не по `d.categoryPath`: в документе путь
   из названий (нужен эмбеддингу), в каталоге — slug-и. Документ из-за этого не меняется.
4. **Порог в `PlatformSetting`.** На 2048 живой замер дал один тип 0.6–0.77, разнотипные 0.2–0.5;
   стартовые 0.75 отсекали всё, seed снижен до 0.55. После перехода на 1024 замер повторён:
   один тип 0.598–0.778, разнотипные до 0.511 (плед/шарф — 0.622), 0.55 остаётся рабочим.
   Fallback в коде — 0.55, значение зажимается в `[0, 1]`, мусор в JSON не ломает выдачу.
5. **Таймаут эмбеддинга запроса 5 с** (у воркера 30 с): иначе деградация наступает через полминуты.
   Порт получил необязательный `timeoutMs`, адаптер подставляет его в `AbortSignal.timeout`.
6. **Нет кэша эмбеддингов запроса и нет пагинации.** Один вызов на запрос — десятки токенов;
   курсор по `score` даёт нестабильные страницы. Для MVP это дешевле и честнее.
7. **Тесты детерминированные.** `FakeEmbeddingProvider.nextVector` возвращает фиксированный вектор
   запроса, векторы документов вставляются в `ProductEmbedding` напрямую: проверяется SQL, фильтры
   и порог, а не «семантика» хэша. Реальная релевантность проверена живым прогоном.
8. **UI:** результаты на `/?q=...` (фильтры и категории остаются), поиск в шапке, плашка
   `degraded`, «Похожие» секцией в карточке; при пустом/ошибочном списке блок скрывается.
9. **Изоляция e2e.** `EmbeddingJob` переживает удаление товара; в тестах воркер выключен, поэтому
   задачи прошлых прогонов занимали пачку и ломали ожидания. `global-setup` очищает search-таблицы,
   а `catalog`/`media` e2e удаляют свои задачи/документы/векторы после себя.

## DoD

| Требование | Результат |
|---|---|
| Текстовый запрос находит товар | живой прогон: `q=плед` → «Плед крупной вязки» (0.458), затем «Подушка из льна», «Шарф из шерсти»; интеграционный тест на порядке по косинусу |
| «Похожие» без самого товара и скрытых | интеграционный тест: self исключён, hidden/unpublished/out-of-stock/скрытая мастерская отсутствуют; порог 0.75 отсекает 0.6, порог из `PlatformSetting` меняет выдачу |
| При выключенном AI выдача не падает | e2e без `AI_*`: `200`, `degraded: true`, товар найден FTS; интеграционный тест с `provider.failure` |
| Порог меняется без релиза | интеграционный тест: `similar_threshold=0.5` → появляется второй товар, затем значение возвращается |
| Веб | поиск в шапке, `/?q=...` с фильтрами, плашка `degraded`, блок «Похожие»; component-тест на режим поиска и обычный каталог |

## Тесты

| Уровень | Кол-во | Что покрыто |
|---|---|---|
| API unit | 148 (+15) | `SearchService`: вектор/FTS-деградация, фильтры, 404, скрытые мастерские, порог, clamp; `PlatformSettingsService`: fallback, мусор, `setNumber` |
| API e2e/integration | 60 (+9) | порядок по косинусу, категория/цена/наличие, hidden/unpublished/out-of-stock, FTS без AI, «похожие», порог из БД, контракт 400/404/422 |
| Web | 16 (+5) | query string с кириллицей, кодирование id, `degraded`-баннер, переключение поиск/каталог |

Живой прогон: 9 демо-товаров, 9 векторов. `GET /api/search?q=плед` — `degraded: false`, 5 товаров;
`GET /api/products/:id/similar` с seed `0.55` — «Шарф из шерсти» (0.622). С ключом AI ни один
запрос не завершился `500`; e2e без ключа отдаёт FTS.

## Риски и что дальше

- `embed-5-fast` даёт довольно «плотные» векторы: 0.55 — компромисс для демо, на большом каталоге
  порог надо пересчитать по разметке. Это и есть причина хранить его в БД.
- `to_tsvector('russian', …)` должен совпадать с индексом; при смене конфигурации FTS индекс надо
  пересоздать (пока это одна миграция).
- Точный перебор по косинусу рассчитан на 5–10k товаров; дальше — `halfvec` или HNSW.
  После перехода на `vector(1024)` HNSW уже допустим (лимит pgvector — 2000), но включать его
  раньше 5–10k товаров не стоит: exact scan честнее по recall.
- Гибрид RRF (BM25 + вектор) и кэш запросов сознательно не входят в этап 4.
- `UserInteraction`, рекомендации и `degraded` для них — этап 7.


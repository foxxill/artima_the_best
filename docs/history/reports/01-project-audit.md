# artima — полный аудит проекта (отчёт №1)

> **Исторический снимок** от 30.11.2026 (HEAD `6926480`). Часть находок с тех пор закрыта
> (этапы 11–13); структура каталогов и пути в тексте — на дату снимка (`docs/analis`,
> `docs/ideas`, `docs/dev_stages`, `docs/reports`, `docs/ARCHITECTURE-MVP.md` переехали —
> см. `docs/README.md`). Актуальное состояние — `docs/ARCHITECTURE.md`, `docs/API.md`,
> `docs/DATA-MODEL.md`.

**Дата:** 30.11.2026 · **Репозиторий:** `art_shop` · **HEAD:** `6926480` (ветка `main`, рабочее дерево чистое)
**Цель аудита:** оценить, насколько бэкенд готов к полностью рабочему состоянию «всё, кроме аутентификации и оплаты», зафиксировать что работает, что осталось доделать, что переделать и где документация врёт.

> Документ написан по результатам чтения **всего** репозитория (код, схемы, миграции, скрипты, тесты, документация, CI, Compose) и **живых проверок** (unit-тесты, типы, Prisma, depcruise, состояние БД и запущенных процессов).
> Пути указаны от корня монорепозитория. Где важно — с файлом и строкой.

---

## Содержание

1. [Резюме для руководителя](#1-резюме-для-руководителя)
2. [Как проверялось](#2-как-проверялось)
3. [Карта проекта](#3-карта-проекта)
4. [Что сделано и работает как надо](#4-что-сделано-и-работает-как-надо)
5. [Реестр HTTP-эндпоинтов](#5-реестр-http-эндпоинтов)
6. [Состояние данных dev-стенда](#6-состояние-данных-dev-стенда)
7. [Сводная таблица «работает / не работает»](#7-сводная-таблица-работает--не-работает)
8. [Что осталось доработать — P0](#8-что-осталось-доработать--p0)
9. [Что осталось доработать — P1](#9-что-осталось-доработать--p1)
10. [Что надо переделать (архитектурный долг)](#10-что-надо-переделать-архитектурный-долг)
11. [Найденные дефекты и странности](#11-найденные-дефекты-и-странности)
12. [Рассинхрон документации с кодом](#12-рассинхрон-документации-с-кодом)
13. [Безопасность (вне цели, но важно)](#13-безопасность-вне-цели-но-важно)
14. [Открытые вопросы к продукту](#14-открытые-вопросы-к-продукту)
15. [План действий: что делать дальше](#15-план-действий-что-делать-дальше)
16. [Приложение: чек-лист приёмки демо](#16-приложение-чек-лист-приёмки-демо)

---

## 1. Резюме для руководителя

**Коротко: бэкенд функционально готов на уровне MVP-демо и это подтверждено тестами. Блокирует не «недописанный код», а три вещи: устаревший запущенный процесс API, недоделанный UI кабинета мастера и два архитектурных долга по транзакциям.**

Состояние по фактам:

| Направление | Оценка | Комментарий |
|---|---|---|
| Архитектура и границы модулей | 🟢 9/10 | 10 модулей, разделение domain/application/infrastructure/presentation, depcruise 262 модуля без нарушений, `search` изолирован тестом |
| Каталог, остатки, корзина | 🟢 9/10 | keyset-листинг, атомарный резерв, CHECK-инварианты, покрыто e2e/integration |
| Медиа (загрузка фото) | 🟢 8/10 | presigned upload + sharp + webp + `MediaUsage`; минус — работа через fallback s3rver и нет reconciliation-воркера |
| Поиск и рекомендации | 🟢 8/10 | векторы 1024, FTS-деградация, «похожие», сигналы; минус — нет гибридного поиска и обработки смены модели |
| Заказы и checkout | 🟡 7/10 | идемпотентность и резервы сделаны честно; минус — нет компенсации частичного сбоя оплаты и общий `tx` в `catalog` (12B) |
| Качество кода и тесты | 🟢 9/10 | 206 unit + 38 web зелёные, typecheck/prisma/depcruise зелёные |
| Документация | 🟡 7/10 | очень подробная, но местами отстала от кода (5–7 расхождений) |
| Готовность к запуску на демо | 🟡 6/10 | нужен перезапуск API и кнопки lifecycle в кабинете мастера |
| Готовность к проду | 🔴 2/10 | сознательно: нет реальной оплаты, refresh/CSRF/rate-limit (вне цели этого аудита) |

**Три главных действия, которые дают максимальный эффект:**

1. Пересобрать и перезапустить API (`npm run api:build` + рестарт) — сейчас на `:3000` крутится сборка от 27.11, в которой нет маршрутов этапов 11–12.
2. Доделать UI кабинета мастера: снять с публикации / архив / восстановить / скрыть + редактирование галереи и категории. API уже готов и протестирован.
3. Закрыть транзакционный долг (12B + компенсация checkout) — это единственное место, где при сбое возможны «двойные» заказы.

---

## 2. Как проверялось

### 2.1. Окружение

| Компонент | Фактическое состояние |
|---|---|
| Node / npm | `v22.16.0` / `11.4.1` (в `engines`: `>=22.12 <25`, `.nvmrc` = 24) |
| PostgreSQL + pgvector | контейнер `art_shop_pg`, up 5 дней, порт `5433` |
| MinIO | контейнер **не запущен**; вместо него S3-эмулятор `s3rver` на `:9000` (в `.env`: `S3_EMULATOR=true`, ключи `S3RVER`) |
| API | процесс на `:3000`, PID 27496, **старт 27.11 06:35** |
| Web (Vite dev) | процесс на `:5173`, старт 25.11 19:30 |

### 2.2. Выполненные проверки (только чтение, ничего не менялось)

| Команда / действие | Результат |
|---|---|
| `npx tsc --noEmit -p tsconfig.test.json` (api) | ✅ ошибок нет |
| `npx tsc -p tsconfig.json --noEmit` (web) | ✅ ошибок нет |
| `npx vitest run` (api) | ✅ **38 файлов / 206 тестов** |
| `npx vitest run` (web) | ✅ **13 файлов / 38 тестов** |
| `npx prisma validate` | ✅ `The schemas at prisma\schema are valid` |
| `npx prisma migrate status` | ✅ 15 миграций, `Database schema is up to date!` |
| `npx depcruise src --config .dependency-cruiser.cjs` | ✅ `no dependency violations found (262 modules, 652 dependencies)` |
| `GET /api/health/ready` (живой API) | ✅ `{"status":"ok","db":"ok"}` |
| `GET /api/categories`, `GET /api/products?limit=2` | ✅ 200, витрина artima отдаёт данные |
| `SELECT ...` по 10 схемам dev-БД | см. §6 |
| Прямой FTS-запрос к `search."ProductSearchDoc"` | ✅ `CROSS JOIN plainto_tsquery(...) AS q` работает, GIN-индекс на месте |

**Что не запускалось и почему.** e2e/integration (`npm run test:e2e`, по документации 95 тестов) требуют `TRUNCATE` тестовой базы `art_shop_test`, поэтому e2e-цифры взяты из отчётов этапов, а не перепроверены. Рекомендация — прогнать `npm run api:check` отдельным окном.

### 2.3. Ключевая находка окружения

В логе старта работающего процесса (`api-demo.log`) у `SellerCatalogController` зарегистрированы только:
`GET /api/seller/products`, `POST /api/seller/products`, `PATCH /api/seller/products/:id`, `POST .../publish`, `PATCH .../variants/:variantId/stock`.

Маршрутов `unpublish`, `archive`, `restore`, `visibility` — **нет**, хотя в коде они есть
(`apps/api/src/modules/catalog/presentation/seller-catalog.controller.ts:59-90`).
Плюс живой `GET /api/products` не содержит поля `imageThumbUrls`, которое текущий код всегда отдаёт
(`apps/api/src/modules/catalog/infrastructure/prisma-product.repository.ts:121`).

**Вывод:** процесс на `:3000` собран до этапов 11–12. Код в репозитории новее того, что видит пользователь.
Это же расхождение уже фиксировалось в `docs/dev_stages/stage10.md` («Запущенный ранее API на `:3000` был собран до этапа 10»).

---

## 3. Карта проекта

### 3.1. Монорепозиторий

```
art_shop/
├── apps/api/         NestJS 12 + Prisma 7 (ESM), PostgreSQL 18 + pgvector
├── apps/web/         Vite 8 + React 19 + TypeScript 6 + Tailwind 4
├── docs/             архитектура, API, эксплуатация, отчёты этапов
├── docker-compose.yml  Postgres+pgvector (art_shop_pg), MinIO (art_shop_minio)
├── .github/workflows/ci.yml  Postgres-сервис + lint/typecheck/test/web build
└── package.json      npm workspaces + скрипты верхнего уровня
```

Root-скрипты: `dev`, `api:*`, `web:*`, `lint`, `typecheck`, `check`/`check:all`, `migrate:*`,
`prisma:*`, `seed:categories`, `seed:demo`, `media:init`, `embeddings:backfill|status`,
`search:rebuild`, `smoke:stage1|stage2`.

### 3.2. Модули бэкенда (`apps/api/src/modules`)

| Модуль | Слои | Что делает | Публичный API (`index.ts`) |
|---|---|---|---|
| `identity` | есть | register/login/logout/me, argon2id, JWT-cookie | `AuthService`, `setAuthCookie` |
| `users` | есть | профиль (имя, телефон, аватар) | `UsersService` |
| `shops` | есть | мастерская, витрина, активные id | `ShopsService`, `Shop` |
| `media` | есть | presigned upload, sharp→webp, `MediaUsage`, cleanup | `MediaService` |
| `catalog` | есть | категории, товары, варианты, остатки, резервы, листинг | `CatalogService` |
| `cart` | есть | корзина в БД со снимками | `CartService` |
| `orders` | есть | checkout, заказы, переходы, таймер оплаты | `OrderService`, `CheckoutService` |
| `payments` | только infra | `FakePaymentProvider` (auto/manual) | `PaymentsModule` |
| `search` | есть | документ, векторы, поиск, «похожие», рекомендации | `SearchProjection`, `RecommendationService`, `EmbeddingQueue` |
| `platform` | есть | `PlatformSetting`, `IdempotencyRecord` | `PlatformSettingsService`, `IdempotencyService` |
| `health` | — | liveness/readiness | — |

Плюс ядро `apps/api/src/shared`: `kernel/config` (zod-схема env), `kernel/errors` (DomainError + фильтры),
`kernel/web/auth` (AuthGuard, RolesGuard, OptionalAuthGuard, cookie, decorators), `kernel/web`
(ZodValidationPipe, requestId, setupApp), `kernel/persistence` (UnitOfWork), `kernel/storage`
(ObjectStorage), `database` (PrismaService, PrismaUnitOfWork).

### 3.3. Схемы БД (10, все миграции применены)

| Схема | Таблицы |
|---|---|
| `identity` | `Account`, `AccountRole` |
| `users` | `Profile` |
| `media` | `MediaAsset`, `MediaDerivative`, `MediaUsage` |
| `shops` | `Shop` |
| `catalog` | `Category`, `Product`, `ProductVariant`, `ProductImage`, `StockReservation`, `StockMovement` |
| `cart` | `Cart`, `CartItem` |
| `orders` | `Checkout`, `Order`, `OrderItem`, `OrderStatusHistory` |
| `payments` | `PaymentDeal`, `Payment` |
| `search` | `ProductSearchDoc`, `SearchCategory`, `UserProductSignal`, `ProductEmbedding` (`vector(1024)`), `EmbeddingJob`, `UserInteraction` |
| `platform` | `PlatformSetting`, `IdempotencyRecord` |

Межмодульные ссылки — строковые id **без** `@relation`; владелец данных отдаёт снимок через публичный порт
(`SearchProjection.apply`, `MediaService.syncProductMedia`).

### 3.4. Фоновые процессы (внутри процесса API, без очередей)

| Воркер | Где | Что делает | Флаг |
|---|---|---|---|
| `EmbeddingWorker` | `search` | пачка 5, интервал 2 с, `SKIP LOCKED`, backoff, 5 попыток, восстановление зависших `RUNNING` | `EMBEDDING_WORKER_ENABLED` |
| `SearchMaintenanceWorker` | `search` | TTL `UserInteraction`, чистка старых `DONE/FAILED` задач | `SEARCH_MAINTENANCE_WORKER_ENABLED` |
| `MediaCleanupWorker` | `media` | `PENDING/FAILED` старше TTL, `READY` без usage | `MEDIA_CLEANUP_WORKER_ENABLED` |
| `OrderMaintenanceWorker` | `orders` | `Checkout` без заказов | `ORDER_MAINTENANCE_WORKER_ENABLED` |
| `OrderExpiryWorker` | `orders` | отмена неоплаченных, освобождение «осиротевших» резервов, чистка idempotency | `PAYMENT_EXPIRY_WORKER_ENABLED` |

### 3.5. Frontend (`apps/web/src`)

- `api/` — клиент (`apiRequest` c `credentials: 'include'`, `ApiError`), типы ответов, модули эндпоинтов;
- `app/` — routes, layout, сессия (`/api/auth/me` как единственный источник), `RequireAuth`;
- `features/` — auth, catalog, product, search, recommendations, cart, orders, seller, shop, profile;
- `ui/` — Logo, Chip, Badge, PageState; `lib/` — деньги (копейки ↔ рубли), даты.

Маршруты: `/`, `/shops/:shopSlug`, `/shops/:shopSlug/products/:productSlug`, `/login`, `/register`,
`/cart`, `/checkout`, `/orders`, `/orders/:id`, `/seller`, `/seller/orders`,
`/pay/sbp/:id`, `/dev/pay/:id`, `/profile`, `*`.

---

## 4. Что сделано и работает как надо

### 4.1. Каркас и правила

- ESM с `.js` в относительных импортах, `verbatimModuleSyntax`, строгий tsconfig (`strict`, `noUncheckedIndexedAccess`).
- Prisma Client генерируется в `apps/api/src/generated/prisma` (в `.gitignore`), `@prisma/client` напрямую не используется.
- Деньги — только `Int` в копейках с суффиксом `Minor`; `Decimal` запрещён. Работает `splitOrderAmounts` (`shared/kernel/money.ts`).
- Репозитории — `abstract class` в `domain`, Prisma — только в `infrastructure`. Проверяется depcruise (262 модуля, 0 нарушений).
- Публичный API модуля — только `index.ts`; чужие `domain/application/infrastructure` не импортируются.
- `process.env` читается только в `shared/kernel/config` и `prisma.config.ts`.
- Единый конверт ошибок `{ code, message, details?, requestId }`; `DomainError` с фабриками статусов (`422/401/403/404/409/412`), catch-all фильтр не раскрывает стек.

### 4.2. Identity (Gate 0) — работает

- `POST /api/auth/register` → `201` + cookie; `POST /api/auth/login` → `200` + cookie; `POST /api/auth/logout` → `204`; `GET /api/auth/me` берёт роли и статус **из БД**, а не из токена.
- Пароль — argon2id (`@node-rs/argon2`, 19 MiB / 2 прохода / 1 поток), хеш-пустышка для неизвестного email (защита от тайминг-атаки).
- Cookie `access_token`: `httpOnly`, `SameSite=Lax`, `Secure` в проде, `maxAge` из `JWT_ACCESS_TTL` (`7d`).
- `AuthGuard` проверяет подпись и статус аккаунта (`BLOCKED` → `403 ACCOUNT_BLOCKED`), `RolesGuard` — роли из principal.
- Создание мастерской перевыпускает cookie с ролью `SELLER` (`shops.controller.ts:54`).
- `NODE_ENV=production` + `PAYMENT_PROVIDER=fake` намеренно падает на старте (`FAKE_PAYMENTS_FORBIDDEN_IN_PRODUCTION`).

### 4.3. Shops — работает

- `POST /api/shops` (роль выдаётся до создания мастерской — «безвредная роль вместо недоступной мастерской»), повтор → `409 SHOP_ALREADY_EXISTS`.
- `GET /api/shops/me` — `404 SHOP_NOT_FOUND` как «мастерской ещё нет» (роль не требуется) — осознанное, документированное решение.
- `PATCH /api/shops/me` — название/город/контакты/доставка; `GET /api/shops/:slug` — только `ACTIVE` и не скрытая.
- `listActiveShopIds()` — публичный API, которым `catalog`/`search` фильтруют витрину без чтения `shops."Shop"`.

### 4.4. Media — работает

- Двухфазная загрузка: `POST /api/media/uploads` (presigned `PUT`) → файл идёт **напрямую в S3** → `POST /api/media/:id/complete`.
- Формат проверяется по содержимому через `sharp`, перекодирование в webp: `full` ≤ 2000 px, `card` 800, `thumb` 320; исходник удаляется (в нём EXIF).
- Лимиты: 10 МБ на файл, 10 фото на товар, JPEG/PNG/WebP/AVIF; без `S3_*` — `503 MEDIA_UNAVAILABLE` (клиент S3 создаётся лениво, API стартует без хранилища).
- `MediaUsage` — собственный источник истины о привязках: `media` не читает `catalog.*`, `catalog` вызывает `syncProductMedia`.
- `DELETE /api/media/:id` → `204`, привязанный файл → `409 MEDIA_IN_USE`.
- `MediaCleanupWorker` убирает `PENDING/FAILED` старше TTL и `READY` без usage старше 168 ч.

### 4.5. Catalog — работает

- Дерево категорий (38 узлов, ровно 5 корней artima) строится из `path`/`depth`/`position`; `GET /api/categories` попутно обновляет снимок `search.SearchCategory`.
- Листинг `GET /api/products` — **один параметризованный SQL** (`Prisma.sql`): `status=PUBLISHED`, `isHidden=false`, `publishedAt IS NOT NULL`, `shopId IN (витринные)`, поддерево категории по `path LIKE '...%'`, цена, `inStock` (`stockQty - reservedQty > 0`), теги через `unnest` + `IN`, keyset-курсор.
- Сортировки `new / price_asc / price_desc`; курсор `v2|sort|key|id` (base64url) хранит ключ своей сортировки, legacy-курсор `publishedAt|id` = `new`, чужой курсор → `422 INVALID_CURSOR`.
- Элемент листинга отдаёт `tags`, `category { slug, name }`, `leadTimeDays`, `imageUrls` = **card**, `imageThumbUrls` = thumb.
- Карточка — `GET /api/shops/:shopSlug/products/:slug` с `OptionalAuthGuard`: открытие вошедшим не-владельцем пишет сигнал `VIEW`, ошибка записи карточку не ломает.
- Seller API: создание (с генерацией `id` заранее ради `MediaUsage` + компенсация при сбое), полная замена вариантов, `publish` (идемпотентный, `publishedAt` не сдвигается), `unpublish`, `archive`, `restore`, `visibility`, `adjustStock`.
- Деактивация «пропавших» вариантов вместо удаления (есть резервы и движения), «реактивация» одноимённого варианта — обход уникального индекса.
- `priceFromMinor` = минимум по **активным** вариантам, пересчитывается при правке.
- Lifecycle-операции обновляют `search.ProductSearchDoc` **после commit**; задача эмбеддинга создаётся только при изменении «документа» (название, описание, категория, материалы, теги, названия/атрибуты вариантов), но не при правке цены/остатка/`leadTimeDays`/галереи.

### 4.6. Остатки и резервы — работают

- Атомарный резерв: `UPDATE "catalog"."ProductVariant" SET "reservedQty" = "reservedQty" + $qty ... WHERE "stockQty" - "reservedQty" >= $qty` — при гонке второй апдейт вернёт 0 строк → `409 OUT_OF_STOCK`.
- Безлимит (`stockQty = null`) не трогает `reservedQty`, но пишет `StockReservation` ради `salesCount`.
- `commit` списывает остаток и уменьшает резерв, пишет `StockMovement(ORDER_PAID)` и увеличивает `salesCount`; `release` возвращает только резерв; `restock` (отмена оплаченного) возвращает остаток и уменьшает `salesCount`.
- DB-инварианты: `ProductVariant_reservedQty_range_chk`, `ProductVariant_stockQty_nonneg_chk`, `ProductVariant_mto_no_reserve_chk` (нельзя уйти в безлимит при активных резервах) — проверено списком CHECK в живой БД.
- `releaseExpiredReservations` — страховка от резервов, потерянных при падении процесса.

### 4.7. Поиск, «похожие», рекомендации — работают

- `search` **self-contained**: документ (`ProductSearchDoc`), категории (`SearchCategory`), сигналы (`UserProductSignal`), векторы (`ProductEmbedding`) — всё в своей схеме; runtime-SQL не содержит `"catalog".`, `"cart".`, `"orders".` (это проверяет `search-schema-isolation.spec.ts`).
- Публичный контракт: `SearchProjection.apply(snapshot, { requestEmbedding })`, `applyCategories`, `remove`.
- Документ — чистая функция `buildDocument`: название, категория, материалы, теги, описание, варианты. Цена/остаток/картинки в него не входят, поэтому правка цены не тратит токены.
- `sourceHash` включает `model:dimensions`; повторный пересчёт с тем же хешем закрывает задачу без вызова модели.
- Воркер: `FOR UPDATE SKIP LOCKED`, пачка 5, интервал 2 с, backoff `30s·2^n`, 5 попыток → `FAILED` с `lastError`; `RUNNING` старше 10 минут возвращается в `PENDING` при старте.
- `saveDocAndEmbedding` пишет документ/вектор только если `sourceVersion` не изменился — не перетирает более новую версию.
- Поиск: эмбеддинг запроса с таймаутом 5 с, точный перебор по косинусу (`1 - (embedding <=> $1)`); фильтры категория/цена/наличие; только витринные мастерские; `degraded: true` + `plainto_tsquery('russian')` по GIN-индексу при недоступном AI.
- «Похожие»: `GET /api/products/:productId/similar` берёт **сохранённый** вектор (модель не вызывается), порог `similar_threshold` из `platform.PlatformSetting` (seed `0.55`), исключает сам товар, скрытые и без остатка.
- Рекомендации: `GET /api/recommendations` только для вошедшего; окно 50 товаров за 30 дней, вес `ORDER=3 / CART=2 / VIEW=1`, усреднение векторов, исключение просмотренного/в корзине/купленного; холодный старт — популярное по `salesCount`/`publishedAt` с `degraded: true`.
- Ошибки записи сигналов и рекомендаций проглатываются с `warn`-логом — карточка/корзина/оплата не падают из-за поиска.

### 4.8. Корзина — работает

- `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/:id`, `DELETE /api/cart/items/:id`, `DELETE /api/cart` — только для вошедшего; пустая корзина = `200`, не `404`.
- Снимки названия/варианта/цены/обложки для быстрого рендера; повторное добавление увеличивает количество; qty 1–10 в сервисе и в CHECK `CartItem_qty_range_chk`.
- Доступность пересчитывается при каждом чтении (скрытый/снятый товар, неактивный вариант, скрытая мастерская, нехватка остатка) и сохраняется в `isAvailable`; позиция не удаляется сама.
- Корзина **не резервирует** остатки; checkout перечитывает каталог.
- После изменения корзины синхронизируется `search.UserProductSignal(inCart)` — рекомендации не читают `cart.*`.

### 4.9. Checkout, заказы, заглушка оплаты — работают

- `POST /api/checkout` требует `Idempotency-Key`; ключ пишется **до** чтения корзины (повтор после очистки корзины возвращает сохранённый ответ, а не `CART_EMPTY`).
- Идемпотентность: уникальный `(scope, key)`, `requestHash` (другое тело → `409 IDEMPOTENCY_KEY_REUSED`), placeholder `statusCode = 0` = «выполняется», TTL 24 ч, сброс «зависших» через 10 минут, ошибка сохраняется в записи (`CHECKOUT_PAYMENT_FAILED`).
- Один checkout → по одному заказу на мастерскую; позиции и цены фиксируются снимками; комиссия и выплата считаются `splitOrderAmounts` и сохраняются в заказе.
- Номер заказа `HM-YYYY-NNNNNN` из последовательности `orders."order_number_seq"` — конкурентно-безопасно.
- Проверки: `SHOP_NOT_ACTIVE`, `OWN_SHOP_CHECKOUT`, `DELIVERY_REQUIRED`, `PICKUP_UNAVAILABLE`, `DELIVERY_ADDRESS_REQUIRED`, `DUPLICATE_DELIVERY`, `DELIVERY_SHOP_MISMATCH`, `CART_ITEM_UNAVAILABLE`, `PRICE_CHANGED`, `OUT_OF_STOCK`.
- Заказы, позиции и резервы создаются **в одной транзакции**; `Checkout` получает `COMPLETED`.
- `FakePaymentProvider` проходит тот же путь, что реальный провайдер: `PaymentDeal` + `Payment`; `auto` → `SUCCEEDED` сразу, `manual` → `REQUIRES_ACTION` + `confirmationUrl` (`/pay/sbp/:id` или `/dev/pay/:id`). В БД провайдер всегда `fake`.
- Переходы статусов — условный `UPDATE ... WHERE status = from` + запись в `OrderStatusHistory`; повтор перехода → `412 INVALID_STATUS_TRANSITION`.
- Покупатель: `PAY` (только в manual), `COMPLETE` (только из `SHIPPED`), `CANCEL` (только до оплаты). Продавец: `SHIP` (из `PAID`, для доставки нужен трек), `CANCEL` (из `PAID`, с возвратом остатка и уменьшением `salesCount`).
- `OrderExpiryWorker` раз в минуту отменяет `PENDING_PAYMENT` старше `PAYMENT_TTL_MINUTES`, снимает резерв, отменяет платёж, чистит просроченный idempotency.
- После оплаты: удаление оплаченных позиций из корзины, `recordInteractions('ORDER')`, `markOrdered`, `refreshSearch` по затронутым товарам.

### 4.10. Platform, health, наблюдаемость — работают

- `PlatformSetting` — настройки без релиза (`commission_rate_bps`, `similar_threshold`), значение валидируется сервисом.
- `IdempotencyRecord` — общий механизм для checkout и оплаты.
- `/api/health` (liveness) и `/api/health/ready` (`SELECT 1`) — проверены на живом процессе.
- `requestId` берётся из `x-request-id` или генерируется и попадает в тело ошибки и лог.
- При старте проверяется, что `vector(N)` в БД совпадает с `EMBEDDING_DIMENSIONS` (`SearchSchemaGuard`) — расхождение не даёт стартовать.

### 4.11. Frontend — работает

- Сессия только через `/api/auth/me` (cookie нельзя прочитать из JS), `RequireAuth` с возвратом на исходный URL.
- Каталог: состояние целиком в URL (`category`, `tags`, `minRub`, `maxRub`, `inStock`, `sort`, `q`) — ссылки шарятся, «назад/вперёд» работают.
- Все ключевые сценарии покрыты страницами: витрина, поиск (+плашка `degraded`), карточка (+«похожие», +«в корзину»), корзина (группировка по мастерским), checkout (ключ идемпотентности генерируется один раз на монтирование: `CheckoutPage.tsx:36`), заказы, оплата-заглушка СБП, кабинет мастера (создание товара с загрузкой фото, публикация, остатки, редактирование названия/описания/материалов/тегов/вариантов/срока, настройки мастерской), профиль, страница 404.
- Деньги форматируются на фронте из копеек (`lib/money.ts`), ошибки API показываются сообщением и кодом.

### 4.12. Тесты, CI, качество

- Unit: 38 файлов / 206 тестов (домен, сервисы, DTO, конфиг, воркеры, идемпотентность) — проверено запуском.
- E2E/integration: 12 файлов / 95 тестов по отчётам этапов (auth-shop, cart, catalog, media, orders, orders-manual, recommendations, search, embeddings, резервы, изоляция схем).
- Web: 13 файлов / 38 тестов — проверено запуском.
- Внешние сервисы изолированы: `FakeEmbeddingProvider`, `InMemoryObjectStorage`, fake-оплата, все maintenance-воркеры выключены; `test/env.ts` принудительно переопределяет `DATABASE_URL` на `art_shop_test`.
- CI (`.github/workflows/ci.yml`): Postgres pgvector-сервис, `npm ci`, `prisma:validate`, `lint`, `typecheck`, `api:test`, `web:check`, `web:build`.

---

## 5. Реестр HTTP-эндпоинтов

Все маршруты проверены по контроллерам (`apps/api/src/modules/*/presentation/*.controller.ts`).

### Публичные

| Метод | Путь | Что возвращает |
|---|---|---|
| GET | `/api/health`, `/api/health/ready` | liveness / readiness |
| GET | `/api/categories` | дерево категорий (5 корней) |
| GET | `/api/products` | листинг: `category`, `shop`, `tags`, `sort`, цена, `inStock`, `cursor`, `limit ≤ 48` |
| GET | `/api/shops/:shopSlug/products/:slug` | карточка товара (+сигнал `VIEW` при входе) |
| GET | `/api/shops/:slug` | витрина мастерской (только `ACTIVE` и не скрытая) |
| GET | `/api/search` | поиск: `q`, `category`, цена, `inStock`, `limit`; `{ items, degraded }` |
| GET | `/api/products/:productId/similar` | «похожие», `limit ≤ 24` |

### Аутентификация и профиль

| Метод | Путь | Примечание |
|---|---|---|
| POST | `/api/auth/register` | `201`, cookie |
| POST | `/api/auth/login` | `200`, cookie |
| POST | `/api/auth/logout` | `204`, чистит cookie |
| GET | `/api/auth/me` | роли и статус из БД |
| GET/PATCH | `/api/profile` | профиль текущего аккаунта |

### Мастерская и товары продавца

| Метод | Путь | Роль |
|---|---|---|
| POST | `/api/shops` | вошедший |
| GET | `/api/shops/me` | вошедший (`404` = мастерской нет) |
| PATCH | `/api/shops/me` | `SELLER` |
| GET | `/api/seller/products` | `SELLER` |
| POST | `/api/seller/products` | `SELLER` |
| PATCH | `/api/seller/products/:id` | `SELLER` |
| POST | `/api/seller/products/:id/publish` | `SELLER` |
| POST | `/api/seller/products/:id/unpublish` | `SELLER` |
| POST | `/api/seller/products/:id/archive` | `SELLER` |
| POST | `/api/seller/products/:id/restore` | `SELLER` |
| PATCH | `/api/seller/products/:id/visibility` | `SELLER` |
| PATCH | `/api/seller/products/:id/variants/:variantId/stock` | `SELLER` |

### Медиа

| Метод | Путь | Примечание |
|---|---|---|
| POST | `/api/media/uploads` | `{ contentType, sizeBytes }` → `{ mediaId, uploadUrl, expiresAt, maxBytes }` |
| POST | `/api/media/:id/complete` | `{ status: READY, width, height, urls { full, card, thumb } }` |
| DELETE | `/api/media/:id` | `204` / `409 MEDIA_IN_USE` |

### Корзина, checkout, заказы

| Метод | Путь | Примечание |
|---|---|---|
| GET | `/api/cart` | `CartView` |
| POST | `/api/cart/items` | `{ variantId, qty }` |
| PATCH | `/api/cart/items/:itemId` | `{ qty }` |
| DELETE | `/api/cart/items/:itemId` | удалить позицию |
| DELETE | `/api/cart` | `204` |
| POST | `/api/checkout` | `Idempotency-Key` обязателен, `201` |
| GET | `/api/orders` | свои заказы |
| GET | `/api/orders/:id` | покупатель или владелец мастерской |
| POST | `/api/orders/:id/pay` | manual-режим, `Idempotency-Key` |
| POST | `/api/orders/:id/complete` | из `SHIPPED` |
| POST | `/api/orders/:id/cancel` | покупатель до оплаты / продавец после |
| GET | `/api/seller/orders`, `/api/seller/orders/:id` | `SELLER`, только своя мастерская |
| POST | `/api/seller/orders/:id/ship` | `SELLER`, из `PAID` |
| POST | `/api/seller/orders/:id/cancel` | `SELLER`, из `PAID`, возврат остатка |

### Рекомендации

| Метод | Путь | Примечание |
|---|---|---|
| GET | `/api/recommendations` | только вошедший, до 12 товаров, `{ items, degraded }` |

**Итого 37 маршрутов.** Все они есть в коде; на работающем процессе отсутствуют 4 маршрута lifecycle (см. §2.3).

---

## 6. Состояние данных dev-стенда

Снято прямой выборкой из `art_shop` (схемы `identity`, `shops`, `catalog`, `search`, `cart`, `orders`, `payments`, `media`, `platform`).

| Что | Значение | Как читать |
|---|---|---|
| `identity."Account"` | 17 | демо-аккаунты buyers + мастера |
| `identity."AccountRole"` | `BUYER` 17, `SELLER` 8 | у мастеров обе роли |
| `shops."Shop"` | 7 | в seed 6 мастерских + одна создана руками |
| `catalog."Product"` | `PUBLISHED` 59 | README говорит «58» — расхождение из-за ручного товара/дропа |
| `catalog."ProductVariant"` | 64 | в среднем ~1,1 варианта на товар |
| `catalog."Category"` | 38 | 5 корней, остальное — подкатегории |
| `search."SearchCategory"` | 38 | снимок категорий актуален |
| `search."ProductSearchDoc"` | 59 | документов столько же, сколько опубликованных товаров |
| `search."ProductEmbedding"` | 59 | **векторы полные**, поиск не деградирован |
| `search."EmbeddingJob"` | `DONE` 59 | очередь пустая, ошибок нет |
| `orders."Order"` | `COMPLETED` 1, `PAID` 2 | сквозной сценарий проходил, 2 оплаченных не отправлены |
| `orders."Checkout"` | 3 | по одному на checkout |
| `payments."Payment"` | `SUCCEEDED` 3 | fake-оплата прошла целиком |
| `cart."Cart"` | 5, `cart."CartItem"` 1 | корзины остались у демо-аккаунтов |
| `media."MediaAsset"` | `READY` 3, `FAILED` 1 | один сбойный ассет от 25.11 |
| `media."MediaUsage"` | 1 | 2 `READY`-файла без привязки = сироты в пределах TTL |
| `search."UserInteraction"` | 20 | сигналы `VIEW`/`CART`/`ORDER` пишутся |
| `search."UserProductSignal"` | **0** | ⚠️ при непустой корзине сигналов нет — следствие устаревшего процесса (§2.3) |
| `platform."PlatformSetting"` | `commission_rate_bps=1000`, `similar_threshold=0.55` | seed настроек на месте |
| `search."ProductSearchDoc"` поля | `imageCardUrls` непустые 59/59, `categoryTitle` заполнен 59/59, `document` непустой 59/59, `inStock` 57/59 | проекция консистентна |
| `salesCount` | 5 в `catalog` и 5 в `search` | проекция и источник совпадают |

**Что это значит:**

- Каталог, векторы и проекции — в согласованном состоянии, пересчёт не нужен.
- 2 товара без остатка — нормально, фильтр `inStock` их честно скрывает.
- 1 `FAILED` медиа-ассет и 2 сироты — уберутся cleanup-воркером (TTL 60 мин / 168 ч) или вручную `DELETE /api/media/:id`.
- `UserProductSignal = 0` при наличии корзины — сигнал того, что на стенде работает старая сборка. После перезапуска: любое изменение корзины заполнит таблицу.

---

## 7. Сводная таблица «работает / не работает»

Легенда: ✅ работает и проверено · 🟨 работает, но есть оговорка · ❌ не работает / отсутствует

### Бэкенд

| Возможность | Код | Проверка | Итог |
|---|---|---|---|
| Регистрация/вход/выход, cookie | есть | unit + e2e | ✅ |
| Роли и владение ресурсом | есть | e2e | ✅ |
| Профиль покупателя | есть | e2e | ✅ |
| Создание/правка мастерской | есть | e2e | ✅ |
| Категории, листинг, курсор, теги, сортировка | есть | e2e + живой API | ✅ |
| Карточка товара, «похожие» | есть | e2e | ✅ |
| CRUD товара и вариантов | есть | e2e | ✅ |
| Lifecycle: publish/unpublish/archive/restore/visibility | есть в коде | unit | 🟨 на стенде не активно (нужен рестарт) |
| Остатки, резервы, MTO, гонки | есть | integration | ✅ |
| Presigned upload + webp + `MediaUsage` | есть | e2e на in-memory storage | 🟨 на стенде через s3rver |
| Удаление медиа, cleanup-воркер | есть | unit | ✅ |
| Векторы, воркер, backfill, status | есть | integration + скрипты | ✅ |
| Поиск (вектор + FTS-деградация) | есть | e2e | ✅ |
| Рекомендации + сигналы | есть | e2e | 🟨 `UserProductSignal` заполнится после рестарта |
| Корзина | есть | e2e | ✅ |
| Checkout + идемпотентность | есть | e2e | ✅ |
| Заглушка оплаты (auto/manual/СБП) | есть | e2e | ✅ |
| Заказы: pay/complete/cancel/ship | есть | e2e | ✅ |
| Таймер просрочки, освобождение резервов | есть | unit | ✅ |
| Maintenance-воркеры по модулям | есть | unit | ✅ |
| Health/ready, конверт ошибок, requestId | есть | живой API | ✅ |
| Rate limit / CSRF / refresh | нет | — | ❌ (вне цели) |
| Реальная оплата | нет | — | ❌ (вне цели) |
| Админка, модерация, выплаты, отзывы | нет | — | ❌ (roadmap) |

### Frontend

| Экран | Итог |
|---|---|
| Витрина, фильтры, коллекции, сортировка, «показать ещё» | ✅ |
| Поиск + плашка деградации | ✅ |
| Карточка товара, похожие, в корзину | ✅ |
| Корзина, checkout, экран СБП | ✅ |
| Заказы покупателя, действия | ✅ |
| Заказы мастерской, отправка | ✅ |
| Кабинет мастера: создание товара, загрузка фото, публикация, остатки, редактирование | ✅ |
| Lifecycle-кнопки (снять/архив/восстановить/скрыть) | ❌ нет |
| Редактирование галереи после создания | ❌ нет (API готов) |
| Смена категории в форме правки | ❌ нет (API готов) |
| Профиль, вход, регистрация, 404 | ✅ |

---

## 8. Что осталось доработать — P0

Это блокеры цели «полностью работающий бэк». P0 — то, без чего нельзя показывать систему как готовую.

### P0-1. Пересобрать и перезапустить API на стенде

**Проблема.** Процесс на `:3000` собран до этапов 11–12 (§2.3). На стенде нет lifecycle-маршрутов, листинг без `thumb`, корзина не пишет `UserProductSignal`.

**Что сделать:**
```powershell
npm run api:build          # prisma generate + tsc
# остановить текущий процесс API (PID 27496) и запустить заново:
npm run api:start          # или npm run api:dev
```
**Проверка после рестарта:** в логе старта должны появиться `unpublish/archive/restore/visibility`;
`GET /api/products?limit=1` содержит `imageThumbUrls`; после изменения корзины в
`search."UserProductSignal"` появляется строка.

**Почему P0:** без этого половина уже написанного и протестированного кода недоступна пользователю.

### P0-2. Компенсация частичного checkout (реальный риск двойных заказов)

**Где:** `apps/api/src/modules/orders/application/checkout.service.ts:143-192`.

**Как сейчас:** заказы + резервы создаются в транзакции, затем **вне её** в цикле вызывается
`paymentProvider.createPayment`. Если провайдер падает на втором заказе:
- заказ №1 уже `PAID` (в auto-режиме) и остаток по нему списан;
- корзина **не очищена** (удаление позиций идёт после цикла);
- `IdempotencyRecord` сохраняет `500 CHECKOUT_PAYMENT_FAILED`;
- повтор с **новым** ключом создаст **второй** комплект заказов на те же позиции.

Для fake-провайдера сценарий почти недостижим (он локальный), но код уже написан «как для реального»,
и при подключении ЮKassa это станет боевым дефектом.

**Что сделать (2 варианта, можно совместить):**
1. «Всё или ничего»: перед циклом оплаты пройти все заказы предварительной валидацией провайдера,
   а при сбое — компенсировать уже созданные (перевести в `CANCELLED` + `catalog.release`).
2. Идемпотентный ретрай: хранить в `IdempotencyRecord`/`Checkout` «шаг оплаты» и на повтор
   продолжать с того же заказа, а не создавать новые. Дополнительно: удалять из корзины
   оплаченные позиции по мере оплаты, а не в конце.

**Оценка:** 0,5–1 день + e2e-тест «провайдер упал на втором заказе».

### P0-3. Доделать UI кабинета мастера (API готов)

**Где:** `apps/web/src/api/seller.ts`, `apps/web/src/features/seller/SellerProducts.tsx`,
`apps/web/src/features/seller/ProductEditForm.tsx`.

**Чего нет:**
| Возможность | API | Клиент API | UI |
|---|---|---|---|
| Снять с публикации | `POST .../unpublish` | нет | нет |
| В архив | `POST .../archive` | нет | нет |
| Восстановить из архива | `POST .../restore` | нет | нет |
| Скрыть/показать | `PATCH .../visibility` | нет | нет |
| Галерея после создания | `PATCH` c `imageMediaIds` | нет | нет |
| Смена категории | `PATCH` c `categoryId` | частично (`UpdateProductInput`) | нет |

**Что сделать:** добавить в `api/seller.ts` четыре функции, вывести кнопки в карточке товара
кабинета с подтверждением и обработкой `412 INVALID_STATUS_TRANSITION`, добавить в
`ProductEditForm` выбор категории и редактирование галереи (переиспользовать `ImageUploader`).

**Почему P0:** это единственная часть, где «бэк готов, а продукт — нет». На демо нельзя
показать «снял товар с витрины» без кнопки.

**Оценка:** 1–1,5 дня.

### P0-4. Убрать общий `tx` из `catalog` (долг 12B)

**Где:** `orders` → `catalog.reserve/commit/release/restock(..., tx)`:
`checkout.service.ts:245-256`, `order.service.ts:125-168`, `:235-252`, `:362-379`.

**Почему это P0 архитектурно:** модуль `catalog` принимает `Prisma.TransactionClient` от чужого
модуля (`prisma-stock.repository.ts:374`), то есть фактически участвует в транзакции `orders`.
Правило проекта «модуль = будущий сервис» это нарушает: при выносе `catalog` в отдельный сервис
общая транзакция станет невозможной, и весь checkout придётся переписывать.

**Что сделать:** идемпотентные команды (`reserve(orderId, items)` с проверкой «уже зарезервировано
для этого orderId»), компенсация в `orders` при сбое, отказ от передачи `tx`.
Отдельно: идемпотентность `release/restock` по `orderId` (сейчас защищена статусами резервов — это уже хорошо).

**Оценка:** 1,5–2 дня, требует аккуратных integration-тестов. Отмечено в `docs/ROADMAP.md` как `12B`.

### P0-5. Reconciliation для проекций и медиа

**Где:** `seller-catalog.service.ts:336-358` (`applySearch` — только `warn` при сбое),
`:172-181` (`syncProductMedia` — только `warn`), `catalog.service.ts:215-239` (`refreshSearch` — `catch`).

**Проблема:** если запись в `search.ProductSearchDoc` или `media.MediaUsage` не удалась после commit,
никто это не заметит и не починит: товар будет «на витрине, но не в поиске», файл — «осиротевшим».

**Что сделать:** воркер сверки, который сравнивает `catalog.Product.updatedAt`/`sourceVersion` с
`search.ProductSearchDoc` и повторно применяет снимок; для медиа — сверка `catalog.ProductImage.mediaId`
с `media.MediaUsage`. Дешёвый вариант на первое время: периодический `npm run search:rebuild`
по расписанию (пока не появится воркер).

**Оценка:** 0,5 дня на базовый вариант (переиспользовать `search:rebuild` как cron).

---

## 9. Что осталось доработать — P1

Это не блокеры, но без них бэкенд «неполный» или ведёт себя неожиданно.

| # | Что | Где | Почему важно | Оценка |
|---|---|---|---|---|
| 1 | «Похожие» отвечают `404`, если товара нет в `ProductSearchDoc`, хотя на витрине он есть | `search/application/search.service.ts:68`, `prisma-search.repository.ts:603-609` | `productExists` смотрит в проекцию, а не в каталог: после сбоя проекции карточка товара останется без блока «похожие» и с ошибкой в консоли | 0,5 ч |
| 2 | При «реактивации» варианта по имени `stockQty` из запроса игнорируется | `seller-catalog.service.ts:446-449` + `prisma-product.repository.ts:404-426` | продавец вернул одноимённый вариант и ввёл остаток — остаток молча не применился | 1 ч |
| 3 | При смене `EMBEDDING_MODEL` поиск вернёт пусто и `degraded: false` | `prisma-search.repository.ts:291-292` (INNER JOIN по `model`) | пользователь видит «ничего не найдено» вместо «AI недоступен, ищем по словам»; нужна проверка «есть ли векторы под текущую модель» → degrade | 2 ч |
| 4 | Нет удаления товара вообще (только `ARCHIVED`) | `catalog` | нельзя убрать ошибочно созданный черновик; нужен soft-delete или `DELETE /api/seller/products/:id` с проверкой резервов | 1 день |
| 5 | Нет админки и смены `ShopStatus` (`SUSPENDED`/`CLOSED`) | — | модерация мастерских отсутствует полностью; для MVP-демо допустимо | 2–3 дня |
| 6 | Нет пагинации у `/api/orders`, `/api/seller/orders`, `/api/seller/products` | контроллеры | на демо-данных ок, на реальных объёмах — тяжёлый ответ | 0,5 дня |
| 7 | Транзакции без явных `timeout`/`maxWait`/`isolationLevel` | `shared/database/prisma-unit-of-work.ts:13` | дефолт Prisma — 5 с; checkout на 5+ мастерских с резервами может не уложиться | 1 ч |
| 8 | `OrderStatus.REFUNDED` недостижим, `CheckoutStatus.FAILED` не используется, `MediaStatus.UPLOADED` не выставляется | схема/код | мёртвые состояния в схеме сбивают с толку; либо реализовать, либо задокументировать как задел | 1 ч (док) |
| 9 | `publishedAt` не обновляется при `archive → restore → publish` | `seller-catalog.service.ts:218` | после возврата товар остаётся «старым» в сортировке `new`; продуктовое решение | обсудить |
| 10 | `priceMinor` в корзине — снимок, а checkout сравнивает с живой ценой → `409 PRICE_CHANGED` | `cart` + `checkout.service.ts:364-382` | правильное поведение, но UX: пользователь не видит, какая позиция изменилась, пока не откроет детали ошибки | 0,5 дня (UI) |
| 11 | Нет сквозного `smoke-mvp.mjs` | `apps/api/scripts` | ручные `smoke:stage1/2` не покрывают checkout/оплату | 0,5 дня |
| 12 | CI не запускает `depcruise` и `api:build` | `.github/workflows/ci.yml` | нарушения границ и ошибки сборки поймаются только локально | 15 мин |
| 13 | Нет OpenAPI/генерации типов фронта | — | типы фронта повторяют серверные вручную (`apps/web/src/api/types.ts`) | 2–3 дня |
| 14 | `LOG_LEVEL` объявлен, но не применяется; логи неструктурированные | `config/index.ts:50` | нет `durationMs`, `userId`, маскирования | 1 день |
| 15 | `APP_PUBLIC_URL`, `JWT_REFRESH_*` объявлены и не используются | `config/index.ts` | задел Gate 2 — ок, но стоит помечать в `.env.example` | — |
| 16 | Остались артефакты: 1 `FAILED` медиа, 2 `READY` без usage, `api-demo.log` в корне | данные/файлы | чистота стенда перед демо | 10 мин |

---

## 10. Что надо переделать (архитектурный долг)

### 10.1. Общая транзакция `orders → catalog` (12B) — главный долг

Описано в §8 P0-4. Кратко: `catalog` принимает `Prisma.TransactionClient` и участвует в транзакции
чужого модуля. Это единственное место, где правило «модуль = будущий сервис» реально нарушено
(всё остальное уже приведено в порядок в этапах 11–12).

### 10.2. Компенсация checkout вместо «всё в одной транзакции»

Checkout принципиально состоит из двух фаз: (1) транзакция заказов/резервов, (2) вызовы платёжного
провайдера. Пока вторая фаза не идемпотентна и не компенсируется, система не может гарантировать
«нет двойных заказов». Это надо переделать **до** подключения реальной оплаты.

### 10.3. `shopIds` в SQL как список

`catalog` и `search` фильтруют витрину через `shopId IN (Prisma.join(listActiveShopIds()))`.
На 7 мастерских это идеально, на 5–10 тыс. — тяжёлый `IN` на каждый запрос.
Варианты: денормализовать `isShopVisible` в проекцию (`ProductSearchDoc` уже почти это),
или кэшировать список, или перейти на `EXISTS` с материализованным «витринным» набором.

### 10.4. Точный перебор векторов

Сейчас — честный `ORDER BY embedding <=> $1` без индекса. Для 59 товаров это правильно,
для 5–10 тыс. нужен HNSW/`halfvec` (уже зафиксировано в `docs/ROADMAP.md`).

### 10.5. Воркеры в процессе API

`EmbeddingWorker`, `OrderExpiryWorker` и maintenance-воркеры живут в процессе API и стартуют
при каждом инстансе (кроме отключаемых флагами). При горизонтальном масштабировании нужен
Outbox + BullMQ; сейчас защита — `SKIP LOCKED` и флаги. Для одного инстанса это осознанно и работает.

### 10.6. Рекомендации: усреднение без весов

`findTasteRecommendations` использует веса только для отбора и ранжирования истории, а вектор
интересов — простое `avg(embedding)`. Взвешенное среднее требует своего агрегата, для MVP
признано избыточным (`stage7.md`). При росте значимости рекомендаций — переделать.

### 10.7. Проекции и медиа обновляются «best effort»

Описано в §8 P0-5: нужна сверка, иначе система «тихо расходится» при единичных сбоях.

### 10.8. Дублирование типов фронт ↔ бэк

`apps/web/src/api/types.ts` вручную повторяет серверные интерфейсы. Пока контракт маленький — терпимо,
но каждое изменение ответа требует ручной правки в двух местах. Решение — OpenAPI (P2 в roadmap).

---

## 11. Найденные дефекты и странности

Здесь — всё, что я нашёл при чтении кода и что стоит либо починить, либо зафиксировать как осознанное поведение.
Формат: **что видно** → **почему так** → **что делать**.

### 11.1. «Похожие» проверяют существование товара по проекции, а не по каталогу

`search.service.ts:68` вызывает `search.productExists(productId)`, а реализация читает `search.ProductSearchDoc`
(`prisma-search.repository.ts:603-609`). Если товар есть в `catalog`, но проекция не применилась
(сбой `apply` после commit — а он глушится), эндпоинт вернёт `404 PRODUCT_NOT_FOUND` на существующий товар.
**Делать:** проверять существование в `catalog` через публичный порт или возвращать пустой список.

### 11.2. Остаток «реактивированного» варианта теряется

`syncVariants` при совпадении названия с неактивным вариантом делает `UPDATE` без `stockQty`
(`prisma-product.repository.ts:404-426`), а `collectStockChanges` пропускает варианты без `id`
(`seller-catalog.service.ts:446-449`). Итог: продавец удалил вариант, потом вернул его по имени
и указал остаток — остаток не сохранился, движения склада нет.
**Делать:** для `reusable`-ветки применять `stockQty` через `adjustStock`.

### 11.3. `degraded: false` при пустом результате из-за смены модели

`searchByVector` джойнит `ProductEmbedding` по `model = <текущая модель>`
(`prisma-search.repository.ts:291-292`). Если модель в конфиге поменяли, а векторы не пересчитали,
поиск вернёт пустой список с `degraded: false` — визуально «ничего не нашлось».
**Делать:** проверять наличие векторов нужной модели или при 0 строк переходить на FTS с `degraded: true`.

### 11.4. Частичное обновление галереи сбрасывает все медиа-привязки

`updateProduct` при `hasGalleryChange` всегда вызывает `syncProductMedia(ownerUserId, productId, imageMediaIds ?? [])`
(`seller-catalog.service.ts:175`). Если клиент пришлёт только `imageUrls` (legacy) без `imageMediaIds`,
все привязки к медиа будут сняты. Сейчас UI так не делает, поэтому дефект латентный.
**Делать:** если `imageMediaIds === undefined`, сохранять текущие привязки, а не обнулять.

### 11.5. `randomUUID()` (v4) вместо `uuid(7)` для товаров, заказов и checkout

`catalog.createProduct` и `orders` генерируют id сами (`randomUUID`), а схема объявляет `@default(uuid(7))`.
Сортировка по `id` как tiebreaker работает, но теряется монотонность v7.
**Делать:** `uuidv7()` из `node:crypto` (Node 22 умеет) либо не объявлять v7 в схеме.

### 11.6. Таймер просрочки опирается на `Order.createdAt`, а не на `Checkout.expiresAt`

`listExpiredPending(before)` сравнивает `createdAt` с `now - PAYMENT_TTL_MINUTES`
(`order.service.ts:331`, `prisma-order.repository.ts:240-247`). Пока TTL один и тот же — корректно;
если появится индивидуальный `expiresAt` (разные TTL для СБП/карты) — разойдётся.
**Делать:** брать `Checkout.expiresAt` как источник истины.

### 11.7. Воркеры не делают проход при старте

`OrderExpiryWorker` только ставит `setInterval` на 60 с (`order-expiry.worker.ts:31`), первый проход — через минуту.
**Делать:** вызвать `runOnce()` в `onModuleInit` (как `EmbeddingWorker.recoverStaleJobs`).

### 11.8. `GET /api/seller/orders` без мастерской отдаёт `404 SHOP_NOT_FOUND`

`listMyShop` вызывает `shops.getMyShop`, который бросает `404`. Формально «не найдено», но клиенту
с ролью `SELLER` и без мастерской логичнее `403` или пустой список. Задокументировать либо обработать в UI.

### 11.9. `prepare()` накапливает `priceChanges` между мастерскими

`checkout.service.ts:318` объявляет массив вне цикла по мастерским; фактического бага нет
(исключение бросается при первом изменении), но код читается как общий аккумулятор.
**Делать:** перенести внутрь цикла для ясности.

### 11.10. `POST /api/media/uploads` не ограничивает размер при `PUT`

`presignPut` не задаёт `content-length-range`; размер проверяется на `complete` через `HEAD`
(`media.service.ts:80-88`). Это задокументировано, но означает, что в бакет можно залить большой файл
и не вызвать `complete`. **Делать:** presigned POST-policy с `content-length-range` или bucket-policy.

### 11.11. `UserProductSignal` не заполнен на стенде

Не баг кода, а следствие §2.3: старая сборка не вызывает `replaceCartSignals`.
После рестарта проверить: изменить корзину → в таблице должна появиться строка с `inCart = true`.

### 11.12. Мелочи гигиены

- `api-demo.log` и пустой `api-demo.err.log` в корне (покрыты `*.log`, но визуально мешают).
- В `.env` нет `PAYMENT_TTL_MINUTES`, `PAYMENT_EXPIRY_WORKER_ENABLED`, `*_MAINTENANCE_*`,
  `EMBEDDING_DIMENSIONS` — работают дефолты, но для демо лучше зафиксировать явно.
- `.env` использует `S3RVER`-креды и `S3_EMULATOR=true`; при переезде на MinIO это надо
  переключить вместе с `npm run media:init`.

---

## 12. Рассинхрон документации с кодом

Документация в проекте сильная, но отстала в конкретных местах. Ниже — точный список правок.

| Документ | Что неверно | Как правильно |
|---|---|---|
| `docs/dev_stages/README.md` | в таблице этапов нет `stage13.md` (этап 12A/11A) | добавить строку «12A/11A — `stage13.md` — `search` self-contained» |
| `README.md:22` | «`docs/dev_stages/stage0.md` … `stage10.md`» | перечислять до `stage13.md` |
| `README.md:70` | «6 мастерских и 58 товаров» | на стенде 59 опубликованных товаров и 7 мастерских — уточнить «≈59» или пересчитать seed |
| `docs/DEMO.md:13` | «58 товаров, 6 мастерских» | синхронизировать с фактическим seed/БД |
| `docs/DEMO.md:93-99` | ожидаемые цифры `docs: 30 / vectors: 30 / DONE 30` | сейчас 59/59/59 |
| `docs/DEPLOYMENT.md:94` | «нет удаления и очистки PENDING-сирот» | удаление и cleanup-воркер сделаны в этапе 11 |
| `docs/DATA-MODEL.md:67-72` | «`ProductStatus.ARCHIVED`, `Product.isHidden`, `Shop.isHidden` не имеют UI/эндпоинтов» | эндпоинты есть (этап 11), нет только UI; у `Shop.isHidden` нет ни того, ни другого |
| `docs/API.md:150-165` | в реестре кодов нет `OWN_SHOP_CHECKOUT`, `TOO_MANY_IMAGES`, `PAYMENT_NOT_FOUND`, `CHECKOUT_PAYMENT_FAILED`, `EMAIL_TAKEN`, `INVALID_CREDENTIALS` | дополнить реестр |
| `apps/web/README.md:74-81` | «нет редактирования галереи / снятия с публикации / архивации» — не различает API и UI | уточнить: API готов (этап 11), UI нет |
| `docs/SECURITY.md` | «Медиа-сироты — нет удаления/TTL» | уже есть; обновить таблицу рисков |
| `docs/TESTING.md:22` | 206/95/38 — unit и web совпадают, e2e не перепроверен | пометить дату прогона e2e |
| `docs/ARCHITECTURE-MVP.md` §14 п.4 | «API stage 11; кнопки в web — следующий шаг» | верно по сути, но стоит вынести в P0 |

**Что важно:** `docs/ROADMAP.md` корректно отражает долг `12B`, отсутствие компенсации checkout
и незакрытый `smoke-mvp`. Эти пункты не забыты — они сознательно отложены, и это видно в коде
(комментарии в `checkout.service.ts`, `stage11.md`, `stage13.md`).

---

## 13. Безопасность (вне цели, но важно)

Мы договорились не трогать аутентификацию и оплату. Ниже — фиксация состояния, чтобы не было сюрпризов
при движении к проду.

**Уже сделано правильно:**

- argon2id, хеш-пустышка для неизвестного email, единое сообщение `INVALID_CREDENTIALS`;
- `httpOnly` + `SameSite=Lax` cookie, `Secure` в проде, `COOKIE_DOMAIN` опционально;
- роли проверяются гардом, владение ресурсом — use-case (чужой заказ/товар = `404`, а не `403`);
- SQL только через параметры Prisma (`Prisma.sql`, `$queryRaw`); вектор собирается из проверенных чисел;
- единый конверт ошибок не раскрывает стек; `requestId` для корреляции;
- checkout и оплата идемпотентны; статусы меняются условным `UPDATE`;
- медиа: presigned upload, проверка формата по содержимому, удаление исходника с EXIF;
- `NODE_ENV=production` + fake-оплата не стартует.

**Чего нет (осознанно отложено до Gate 2 / реальной оплаты):**

| Риск | Состояние | Что нужно |
|---|---|---|
| Нет refresh/отзыва сессий | access-JWT живёт 7 дней, logout только чистит cookie | refresh-ротация, отзыв сессий |
| Нет CSRF-токена | `SameSite=Lax` покрывает не все сценарии (в т.ч. state-changing GET отсутствуют — плюс) | CSRF-токен/двойная отправка |
| Нет rate limit | `login`, `register`, медиа, поиск | throttler/Redis или edge rate limit |
| Нет security headers | нет helmet/CSP/HSTS | helmet + CSP + HSTS на проксе |
| Нет подтверждения email и сброса пароля | забытый пароль = пересоздание аккаунта | письма, токены, TTL |
| Роли в токене | старый токен живёт до истечения | короткий TTL + перевыпуск |
| Логи | Nest Logger, `LOG_LEVEL` не применяется | pino + маскирование секретов |
| ПДн | телефон/адрес в заказе | политика хранения/удаления |
| Реальная оплата | fake | ЮKassa + вебхуки + сверка + возвраты |

**Правило для демо:** не открывать Postgres/MinIO в интернет, ставить allowlist/basic-auth перед стендом,
использовать отдельные демо-ключи, не вводить реальные персональные данные.

---

## 14. Открытые вопросы к продукту

Эти решения влияют на код, их лучше принять до следующей итерации.

1. **Восстановленный товар — «новинка» или нет?** Сейчас `publishedAt` сохраняется, значит после
   `archive → restore → publish` товар остаётся на старом месте в сортировке `new`. Оставляем?
2. **Нужно ли удаление товара** (`DELETE`/soft-delete), или архива достаточно навсегда?
3. **Кто управляет категориями?** Сейчас только `seed:categories`; продавец выбирает из готового дерева.
   Нужен ли админ-интерфейс или API для новых категорий?
4. **Модерация мастерских и товаров** — нужна ли на демо или достаточно «всё публикуется сразу»?
5. **Теги как кураторские маркеры** (`лимит`, `кастом`, `ручная работа`) продавец ставит сам.
   Оставляем или переносим в поля `isLimited`/`isCustomizable` (задел в `stage10.md`)?
6. **Формат доставки:** сейчас `pickup`/`shipping` + фиксированная цена мастерской.
   Нужны ли зоны/перевозчики на этом этапе?
7. **Что делать при `PRICE_CHANGED`** на checkout: подсвечивать позиции и предлагать «принять новую цену»
   или просто просить обновить корзину?
8. **Нужен ли `smoke-mvp.mjs`** в CI против dev-стенда или достаточно e2e?

---

## 15. План действий: что делать дальше

### Итерация 1 — «стенд соответствует коду» (0,5 дня)

1. `npm run api:build`, остановить процесс на `:3000`, запустить заново.
2. Проверить: в логе есть `unpublish/archive/restore/visibility`; `GET /api/products` содержит `imageThumbUrls`.
3. Пройти сценарий из `docs/DEMO.md` §4 вручную и записать результат.
4. Проверить `search."UserProductSignal"` после изменения корзины — должна появиться строка.
5. Удалить `FAILED`-медиа и сироты (`DELETE /api/media/:id`), перезапустить `s3rver`/MinIO при необходимости.

**Результат:** демо-стенд показывает актуальные возможности.

### Итерация 2 — «кабинет мастера закрыт по UI» (1–1,5 дня)

1. `api/seller.ts`: `unpublishProduct`, `archiveProduct`, `restoreProduct`, `setProductVisibility`.
2. `SellerProducts.tsx`: кнопки с подтверждением, аккуратная обработка `412 INVALID_STATUS_TRANSITION`.
3. `ProductEditForm.tsx`: выбор категории + редактирование галереи через `ImageUploader` (`imageMediaIds`).
4. Тест `ProductEditForm.test.tsx` дополнить новыми полями; `SellerProducts` — сценарий архивации.

**Результат:** все возможности API видны в интерфейсе.

### Итерация 3 — «мелкие дефекты» (1 день)

1. `productExists` → проверка по каталогу или пустой список вместо `404` (§11.1).
2. `stockQty` для реактивированного варианта (§11.2).
3. `degraded` при отсутствии векторов текущей модели (§11.3).
4. `imageMediaIds === undefined` не должен обнулять привязки (§11.4).
5. `OrderExpiryWorker.runOnce()` при старте (§11.7).
6. `uuidv7()` вместо `randomUUID()` (§11.5).
7. Явные `timeout/maxWait` в `PrismaUnitOfWork`.

**Результат:** предсказуемое поведение на граничных случаях.

### Итерация 4 — «транзакции» (2–3 дня)

1. `12B`: идемпотентные `catalog.reserve/commit/release/restock` без чужого `tx`.
2. Компенсация частичного checkout (§8 P0-2).
3. Integration-тест «провайдер упал на втором заказе», «повтор после сбоя не создаёт дубль».
4. Reconciliation-воркер или cron `search:rebuild` (§8 P0-5).

**Результат:** бэкенд можно подключать к реальному провайдеру без переписывания checkout.

### Итерация 5 — «документация и CI» (0,5 дня)

1. Правки из §12 (11 файлов/мест).
2. CI: добавить `depcruise` и `api:build`.
3. `docs/ROADMAP.md`: отметить закрытое, обновить P0/P1.
4. `docs/dev_stages/stage14.md` с отчётом по итерациям 1–4.

### Порядок приоритетов (если времени мало)

`Итерация 1` → `Итерация 2` → `Итерация 3` (пункты 1–2) → `Итерация 4` → остальное.
Итерация 3 целиком и 5 — можно делать параллельно, они не конфликтуют с 1–2.

---

## 16. Приложение: чек-лист приёмки демо

Проверять после каждой итерации; все пункты — вручную на стенде.

**Инфраструктура**

- [ ] `docker ps` → `art_shop_pg` up, порт `5433`
- [ ] S3-эндпоинт на `:9000` отвечает (MinIO или s3rver)
- [ ] `npm run prisma:validate` и `prisma migrate status` → up to date
- [ ] API стартует без ошибок, в логе `search: vector(1024) совпадает с конфигом`
- [ ] `GET /api/health/ready` → `{ status: ok, db: ok }`

**Данные**

- [ ] `npm run seed:categories` → 38 категорий, 5 корней
- [ ] `npm run seed:demo` идемпотентен (повторный запуск без дублей)
- [ ] `npm run embeddings:backfill` + `embeddings:status` → `DONE` = числу опубликованных, `FAILED` нет
- [ ] `GET /api/products?limit=1` содержит `imageThumbUrls`

**Покупатель**

- [ ] `/register` → `/login` → cookie ставится, `/auth/me` отдаёт роли
- [ ] Витрина: рейл категорий, коллекции `Лимит/Кастом/Ручная работа`, сортировка, «показать ещё»
- [ ] Поиск «плед»/«керамика» отдаёт релевантное; при отключённом AI — плашка `degraded`
- [ ] Карточка: варианты, «похожие», «в корзину»
- [ ] `/cart`: группировка по мастерским, изменение количества, удаление
- [ ] `/checkout`: контакты + способ получения для каждой мастерской, `Idempotency-Key`
- [ ] Повтор checkout с тем же ключом → тот же ответ, без второго заказа
- [ ] `/pay/sbp/:id` → «Я оплатил» → заказ `PAID`, позиции ушли из корзины
- [ ] `/orders/:id` → «Получен» после отправки продавцом

**Мастер**

- [ ] `/seller`: создание мастерской, cookie перевыпущен с `SELLER`
- [ ] Создание товара с загрузкой JPEG → ответ `READY` + `urls.full/card/thumb` открываются
- [ ] Публикация → товар на витрине; повторная публикация идемпотентна
- [ ] Правка цены/остатка не создаёт задачу эмбеддинга; правка названия/описания — создаёт
- [ ] Снятие с публикации / архив / восстановление / скрытие (после итерации 2)
- [ ] `/seller/orders` → «Отправить» с треком (для доставки) и без (для самовывоза)

**Наблюдаемость**

- [ ] `search."UserProductSignal"` заполняется при изменении корзины
- [ ] `search."EmbeddingJob"` без `FAILED`
- [ ] `media."MediaAsset"` без «вечных» `PENDING`
- [ ] `platform."IdempotencyRecord"` не копит просроченные записи

---

*Отчёт подготовлен по состоянию репозитория на 30.11.2026 (HEAD `6926480`). Все выводы проверяемы: команды из §2.2 воспроизводятся на текущем стенде.*

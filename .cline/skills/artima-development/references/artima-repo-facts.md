# ARTIMA — проверенные факты репозитория

Снимок: 2026-12-29, HEAD `169f678` (этапы 5.3–6.1 — в рабочем дереве). Если сомнение — сверяйся с `package.json`, структурой и `docs/STATUS.md`.

## Структура
- `apps/api` — NestJS 12.6, ESM (`"type": "module"`), Prisma 7.10.1 (`@prisma/adapter-pg`), TS 6.0.3, Vitest 5.1.1, dependency-cruiser 18.9, ESLint 9, zod 4.6.
  - `src/modules/<name>/{domain,application,infrastructure,presentation}` + `index.ts` + `<name>.module.ts`;
  - `src/shared/{database,kernel,storage}`; `src/generated/prisma` (генерируется, в git не входит);
  - `prisma/schema/*.prisma` (16 схем + `base.prisma`), `prisma/migrations/*` (58 миграций), `scripts/*.mjs`;
  - `test/{e2e,integration,support}` + `test/env.ts`, `global-setup.ts`, `setup.ts`.
- `apps/web` — React 19.3, Vite 8, Tailwind 4, TanStack Query 5, react-hook-form + zod, react-router 8, Vitest 5 + Testing Library.
  - `src/{api,app,features,ui,lib,test}`.
- `docs/` — индекс `docs/README.md`, статус `docs/STATUS.md`. AI-правила — `.clinerules/*`.
- Node: `.nvmrc` = 24, `engines: >=22.12 <25`; npm workspaces.

## Модули API (16)
`cart`, `catalog`, `community`, `editorial`, `health`, `identity`, `logistics`, `media`, `notifications`, `orders`, `payments`, `platform`, `reviews`, `search`, `shops`, `users`.
`payments` — fake-провайдер (`@Global()` композиционный корень), `PaymentService` (вебхук и статус платежа), `PrismaPaymentRepository`. `health` минимальный. Модуля `analytics` нет (этап 5 «Кабинетов v1» отложен).

## Схемы БД (16)
`identity`, `users`, `media`, `shops`, `catalog`, `cart`, `orders`, `payments`, `search`, `ai`, `platform`, `editorial`, `community`, `reviews`, `notifications`, `logistics`.
`ai` (этап 5.1): `SearchQuery` (разбор запроса с TTL, с 5.3 — `userId`, `resultCount`, `shownShopIds`), `SearchSynonym` (словарь `ST-17`), `SearchFeedback` (API — этап 5.3); расширение `pg_trgm`. `ai` (этап 5.2): `ImageReference` (референс визуального поиска: владелец или гостевая сессия, `mediaId`, `vector(1024)`, признаки, TTL); `media.MediaPurpose` — `PRODUCT | SEARCH_REFERENCE`. `ai` (этап 5.3): `SearchQualitySnapshot` (срез качества за период), `SearchGoldenQuery` (golden set с разметкой). `identity.Account.aiTrainingOptIn` (этап 5.4, `NULL` — значение из конфига). `cart` (этап 6.1): `GuestCart` (`tokenHash @unique`, `expiresAt`), `GuestCartItem`, `CartItem.priceMinorAdded`/`personalization`. `logistics` (этап 6.2): `ShippingProfile`, `ShippingMethod` (тарифы `FIX`/`PER_ITEM`/`WEIGHT`/`FREE_FROM`, зоны РФ), `TaxRule` (сид `VAT_20`); `orders.CheckoutSession` (шаги `CONTACT…REVIEW`, согласия, TTL); `catalog.StockReservation.kind` (`SOFT`/`EXCLUSIVE`) и `checkoutSessionId` (этап 6.3). `payments` (этап 6.4): `PaymentStatus` + `AUTHORIZED`/`CAPTURED`/`PARTIALLY_REFUNDED`/`REFUNDED`, `PaymentEvent` (`providerEventId @unique`), `PaymentSplit` (доля заказа, `captureMode`), `PayoutAccount`. `orders` (этап 6.5): `Checkout.buyerEmail`, `Order.buyerEmailSnapshot`, `GuestOrderAccess` (хеш токена, срок, отзыв), `Order.buyerUserId`/`Checkout.buyerUserId` nullable.

## Воркеры (10) и флаги
| Воркер | Модуль | Env |
|---|---|---|
| `EmbeddingWorker` | `search` | `EMBEDDING_WORKER_ENABLED` |
| `SearchMaintenanceWorker` | `search` | `SEARCH_MAINTENANCE_WORKER_ENABLED` |
| `OrderExpiryWorker` | `orders` | `PAYMENT_EXPIRY_WORKER_ENABLED` |
| `ReservationSweeper` | `orders` | `PAYMENT_EXPIRY_WORKER_ENABLED` |
| `OrderMaintenanceWorker` | `orders` | `ORDER_MAINTENANCE_WORKER_ENABLED` |
| `MediaCleanupWorker` | `media` | `MEDIA_CLEANUP_WORKER_ENABLED` |
| `ProductPublishWorker` | `catalog` | `PRODUCT_PUBLISH_WORKER_ENABLED` |
| `PlatformMaintenanceWorker` | `platform` | `PLATFORM_WORKER_ENABLED` |
| `NotificationOutboxWorker` | `notifications` | `NOTIFICATION_WORKER_ENABLED` |
| `EditorialMaintenanceWorker` | `editorial` | `EDITORIAL_WORKER_ENABLED` |

## Команды (из корня)
| Команда | Что делает | Нужна БД |
|---|---|---|
| `npm run dev` | API (watch) + Vite | да |
| `npm run api:check` | eslint → depcruise → tsc (+test tsconfig) → unit → e2e/integration | да |
| `npm run web:check` | eslint → tsc → vitest | нет |
| `npm run check:all` | `api:check` + `web:check` | да |
| `npm run api:test` | unit + e2e/integration (pretest: `prisma generate`) | да |
| `npm run test:unit -w art-shop-backend -- <путь>` | точечный unit | нет |
| `npm run test:e2e -w art-shop-backend -- <файл>` | точечный e2e | да |
| `npm run api:build` / `npm run web:build` | сборки | нет |
| `npm run prisma:validate` / `prisma:generate` | проверка/генерация Prisma | нет |
| `npm run migrate:dev -- --create-only` | новая миграция без применения | да |
| `npm run seed:categories` / `seed:demo` / `seed:taxonomy` | сиды (порядок: categories → demo → taxonomy) | да |
| `npm run media:init` | бакет S3, CORS, публичное чтение | S3 |
| `npm run embeddings:backfill` / `embeddings:status` / `search:rebuild` | векторы и поисковая проекция | да |
| `npm run smoke:stage1` / `smoke:stage2` | ручные smoke-скрипты | да |

## Тесты и окружение
- Unit: `apps/api/src/**/*.spec.ts`; e2e: `apps/api/test/e2e/*.e2e-spec.ts`; integration: `apps/api/test/integration/*.integration-spec.ts`; web: `apps/web/src/**/*.test.{ts,tsx}`.
- `test/env.ts` принудительно ставит `DATABASE_URL = TEST_DATABASE_URL ?? postgresql://postgres:postgres@localhost:5433/art_shop_test?schema=public`.
- `art_shop_test` создаётся и мигрирует в `globalSetup`; таблицы очищаются; `.mail-test` чистится.
- Никогда не направлять `TEST_DATABASE_URL` на `art_shop`. E2E идут `fileParallelism: false` — два прогона одновременно нельзя.
- Фейки: `FakeEmbeddingProvider`, `InMemoryObjectStorage`, `FakePaymentProvider`. Web-тесты подменяют `src/api` через `vi.mock` (MSW нет).

## CI (`.github/workflows/ci.yml`)
`npm ci` → `npm run prisma:validate` → `npm run api:check` → `npm run web:check` → `npm run api:build` → `npm run web:build`.
Postgres `pgvector/pgvector:pg18` на 5433; `PAYMENT_PROVIDER=fake`, `PAYMENT_FAKE_MODE=auto`, воркеры выключены; `JWT_ACCESS_TTL: 7d` в CI-окружении.

## Env и оплата
- Шаблон — `apps/api/.env.example`. Группы: `AI_*` (`AI_SEARCH_QUERY_TTL_DAYS`, `AI_SEARCH_TYPO_THRESHOLD`, `AI_IMAGE_REFERENCE_TTL_DAYS`, `AI_IMAGE_CLEANUP_BATCH`, `AI_HISTORY_TTL_DAYS`, `AI_TRAINING_OPT_IN_DEFAULT`), `GUEST_SESSION_TTL_DAYS`, `GUEST_ORDER_LINK_TTL_DAYS`, `PAYMENT_WEBHOOK_SECRET`, `S3_*`/`MEDIA_*`, `RATE_LIMIT_*`, `MAIL_*` (`MAIL_TRANSPORT=file`), `NOTIFICATION_*`, `PLATFORM_*`, `PRODUCT_PUBLISH_WORKER_ENABLED`.
- `MAINTENANCE_AUTO_ENABLED` и `SYSTEM_BANNER_CACHE_SECONDS` описаны как план (ADR-0009/план 0.3), в конфиге сейчас отсутствуют.
- Оплата: `PAYMENT_PROVIDER=fake`, `PAYMENT_FAKE_MODE=auto|manual`, `PAYMENT_FAKE_UI=dev|sbp`; в БД провайдер всегда `fake`; `NODE_ENV=production` с fake не стартует.

## Границы модулей (depcruise, error)
`no-cross-module-internals`, `no-circular`, `domain-is-pure`, `prisma-not-in-domain-or-application`, `prisma-client-only-in-infrastructure`.
Дополнительно `search-schema-isolation.spec.ts`: runtime-код `search` не содержит SQL к `"catalog".`, `"cart".`, `"orders".`.
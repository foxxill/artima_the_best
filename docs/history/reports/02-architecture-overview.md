# artima — архитектура и строение проекта (отчёт №2)

> **Исторический снимок** (коммит `930128c`, 02.12.2026). Структура каталогов и пути в тексте —
> на дату снимка (`docs/analis`, `docs/ideas`, `docs/dev_stages`, `docs/reports`,
> `docs/ARCHITECTURE-MVP.md` переехали — см. `docs/README.md`).
> Актуальное состояние — `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/DATA-MODEL.md`.

Документ описывает **как устроен и как работает** код в репозитории `art_shop`: структуру
папок, слои, модули, их ответственность и связи, модель данных, HTTP-контракт, фоновые
процессы и фронтенд.

- Состояние кода: ветка `main`, коммит `930128c`.
- Метод: только чтение исходников и конфигов (миграции, `package.json`, `prisma/schema`,
  контроллеры, сервисы, воркеры, тесты, CI). Приложение не запускалось, данные не менялись.
- Связанные документы: `docs/ARCHITECTURE-MVP.md` (объём MVP и принятые решения),
  `docs/DATA-MODEL.md` (карта схем), `docs/API.md` (контракт),
  `docs/reports/01-project-audit.md` (аудит и техдолг).

## Содержание

1. [Резюме](#1-резюме)
2. [Стек и версии](#2-стек-и-версии)
3. [Карта репозитория](#3-карта-репозитория)
4. [Слоение бэкенда](#4-слоение-бэкенда)
5. [Модули: кто за что отвечает](#5-модули-кто-за-что-отвечает)
6. [Как модули взаимодействуют](#6-как-модули-взаимодействуют)
7. [Модель данных](#7-модель-данных)
8. [HTTP API](#8-http-api)
9. [Ключевые механики](#9-ключевые-механики)
10. [Frontend](#10-frontend)
11. [Эксплуатация и качество](#11-эксплуатация-и-качество)
12. [Ограничения и техдолг](#12-ограничения-и-техдолг)
13. [Приложение: глоссарий и карта файлов](#13-приложение-глоссарий-и-карта-файлов)

---

## 1. Резюме

`art_shop` — монорепозиторий маркетплейса изделий ручной работы (витрина называется
**artima**). В репозитории два приложения и документация:

- `apps/api` — бэкенд на NestJS 12 (ESM) + Prisma 7 + PostgreSQL 18 с расширением
  `pgvector`; 11 модулей, 10 схем БД, фоновые воркеры внутри процесса API;
- `apps/web` — SPA на Vite 8 + React 19 + Tailwind 4, собирается в статику, без SSR;
- `docs` — архитектура, контракт API, эксплуатация и отчёты по этапам.

Ключевые архитектурные решения (подробности — в разделах ниже):

1. **Модульный монолит с жёсткими границами.** Каждый модуль — своя вертикаль
   `domain → application → infrastructure → presentation` и единственный публичный
   `index.ts`. Импортировать чужие внутренности нельзя — это проверяет
   `dependency-cruiser` (раздел 4).
2. **Владение данными по схемам PostgreSQL.** У модуля своя схема (`catalog`, `cart`,
   `orders`, `search`, `media`, …), межмодульные ссылки — обычные строки **без FK**
   (пометка «MVP §4» в схемах). Читать и писать чужую схему нельзя: владелец отдаёт
   снимок через публичный порт (раздел 6).
3. **Проекции вместо JOIN между модулями.** `search` хранит собственную проекцию товара
   (`search."ProductSearchDoc"`), каталог обновляет её через `SearchProjection.apply`;
   `media` хранит `MediaUsage` и отдаёт URL через `MediaService.getPublicUrls`.
4. **Деньги — только целые копейки** (`*Minor`, `integer`), `Decimal`/`float` запрещены
   правилами репозитория; суммы режутся детерминированно (`shared/kernel/money.ts`),
   `platformFeeMinor + sellerPayoutMinor === totalMinor` выполняется всегда.
5. **Явные порты для внешних систем.** `PaymentProvider`, `EmbeddingProvider`,
   `ObjectStorage`, `ImageProcessor`, `PasswordHasher`, `TokenIssuer` — абстракции в
   `domain/ports`, реализации — в `infrastructure`. В тестах подставляются фейки.
6. **Идемпотентность как часть контракта.** `checkout` и `pay` требуют заголовок
   `Idempotency-Key`; ключ и хэш тела пишутся в `platform."IdempotencyRecord"` в той же
   транзакции, что и заказ.
7. **Деградация вместо падения.** Нет AI — поиск уходит на полнотекстовый (FTS); нет
   истории — рекомендации отдают «популярное» с флагом `degraded: true`; нет S3 — медиа
   отвечает `503 MEDIA_UNAVAILABLE`, но приложение стартует.
8. **Никаких брокеров в MVP.** Задачи на пересчёт векторов — строки в БД
   (`EmbeddingJob`) с захватом `FOR UPDATE SKIP LOCKED`; maintenance-воркеры живут в
   процессе API и гасятся флагами `*_WORKER_ENABLED`.

Объём кода (посчитано по репозиторию):

| Область | Файлов | Строк |
|---|---|---|
| `apps/api/src` без `generated` (из них 38 `*.spec.ts`) | 201 | ≈13 600 |
| `apps/api/src/generated` (Prisma Client, в `.gitignore`) | 37 | ≈47 200 |
| `apps/web/src` (из них 13 тестов) | 78 | ≈6 300 |
| Тестовые файлы всего (api unit + e2e + integration + web) | 63 | ≈7 300 |

Из 63 тестовых файлов: 38 unit (`apps/api/src/**/*.spec.ts`), 8 e2e
(`apps/api/test/e2e`), 4 интеграционных (`apps/api/test/integration`), 13 web
(`apps/web/src/**/*.test.{ts,tsx}`).

---

## 2. Стек и версии

### 2.1. Корень

| Что | Версия / значение |
|---|---|
| Формат репозитория | npm workspaces: `apps/api`, `apps/web` |
| Node | `>=22.12 <25` (CI — Node 24), плюс `.nvmrc` |
| Модульная система | `"type": "module"` во всех пакетах (ESM, относительные импорты с `.js`) |
| Dev-запуск | `concurrently` — `api` и `web` одной командой |
| Инфраструктура | `docker-compose.yml`: `pgvector/pgvector:pg18` на `5433`, MinIO на `9000/9001` |
| CI | `.github/workflows/ci.yml` — GitHub Actions |

Root-скрипты (`package.json`) — прокси к workspace-скриптам: `dev`, `api:*`, `web:*`,
`lint`, `typecheck`, `check` (`api:check`), `check:all` (api + web), `migrate:dev|deploy`,
`prisma:generate|validate`, `seed:categories|demo`, `media:init`,
`embeddings:backfill|status`, `search:rebuild`, `smoke:stage1|stage2`.

### 2.2. Бэкенд (`apps/api`)

| Категория | Пакет | Версия | Роль |
|---|---|---|---|
| Framework | `@nestjs/common`, `@nestjs/core`, `@nestjs/platform-express` | ^12.6.0 | HTTP, DI, модули |
| ORM | `prisma`, `@prisma/client` | 7.10.1 | схема, миграции, клиент |
| Драйвер | `@prisma/adapter-pg`, `pg` | ^7.10.1 / ^8.23.1 | подключение через `PrismaPg` |
| Валидация | `zod` | ^4.6.7 | DTO и `APP_CONFIG` |
| Auth | `jose` | ^6.2.18 | JWT, проверка в гардах |
| Пароли | `@node-rs/argon2` | ^2.2.2 | argon2id-хеши |
| Cookie | `cookie-parser` | ^1.4.7 | чтение `access_token` |
| Медиа | `sharp` | ^0.35.5 | декодирование, webp-деривативы |
| S3 | `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` | ^3.1177.0 | MinIO/S3, presigned PUT |
| Тесты | `vitest`, `@nestjs/testing`, `supertest`, `unplugin-swc` | ^5.1.1 / … | unit + e2e (декораторы через SWC) |
| Качество | `eslint` 9, `typescript` 6.0.3, `dependency-cruiser` ^18.9.0 | — | линт, типы, границы |

Скрипты `apps/api/package.json`: `dev` (`nest start --watch`), `build`
(`prisma generate && tsc -p tsconfig.build.json`), `start` (`node dist/main.js`),
`test` (`vitest run` + e2e-конфиг), `test:unit`, `test:e2e`, `lint`, `depcruise`,
`typecheck`, `check` (= lint + depcruise + typecheck + test).

### 2.3. Фронтенд (`apps/web`)

| Категория | Пакет | Версия |
|---|---|---|
| UI | `react`, `react-dom` | ^19.3.1 |
| Роутинг | `react-router` | ^8.5.3 |
| Серверное состояние | `@tanstack/react-query` | ^5.108.4 |
| Формы | `react-hook-form`, `@hookform/resolvers`, `zod` | ^7.92.0 / ^7.0.9 / ^4.6.7 |
| Стили | `tailwindcss`, `@tailwindcss/vite` | ^4.3.5 |
| Сборка | `vite` | ^8.3.8 |
| Тесты | `vitest`, `jsdom`, `@testing-library/*` | ^5.1.1 / ^31.0.1 / ^16.3.3 |

Скрипты: `dev` (Vite :5173), `build` (`tsc --noEmit && vite build`), `preview`,
`lint`, `typecheck`, `test`, `check` (= lint + typecheck + test).

---

## 3. Карта репозитория

```
art_shop/
├── apps/
│   ├── api/                        NestJS 12, ESM
│   │   ├── prisma/
│   │   │   ├── schema/             11 файлов схемы Prisma (base + 10 схем БД)
│   │   │   └── migrations/         15 миграций (SQL, ручные CHECK/индексы)
│   │   ├── scripts/                сиды, smoke, backfill, rebuild, media:init (*.mjs)
│   │   ├── src/
│   │   │   ├── main.ts             bootstrap: dotenv → loadConfig → NestFactory → setupApp
│   │   │   ├── app.module.ts       корневой модуль: 11 модулей + AppConfig + Prisma
│   │   │   ├── modules/            11 бизнес-модулей (см. §5)
│   │   │   ├── shared/
│   │   │   │   ├── kernel/         config, errors, persistence, web, money, result
│   │   │   │   ├── database/       PrismaService, PrismaUnitOfWork, PrismaModule
│   │   │   │   └── storage/        S3ObjectStorage (адаптер ObjectStorage)
│   │   │   └── generated/prisma/   сгенерированный Prisma Client (в .gitignore)
│   │   ├── test/                   e2e, integration, support (фейки), global-setup
│   │   ├── prisma.config.ts        схема/миграции/URL для Prisma CLI
│   │   ├── .dependency-cruiser.cjs границы модулей и слоёв
│   │   ├── vitest.config.ts        unit: src/**/*.spec.ts
│   │   └── vitest.e2e.config.ts    e2e+integration: test/**, globalSetup, без параллелизма
│   └── web/                        Vite 8 + React 19 + Tailwind 4
│       ├── src/{api,app,features,lib,ui,test}/
│       ├── index.html              шрифты Unbounded/Inter, #root
│       └── vite.config.ts          alias @, proxy /api → :3000, vitest jsdom
├── docs/                           архитектура, API, эксплуатация, отчёты
│   ├── reports/                    отчёты (01-project-audit.md, этот файл)
│   ├── dev_stages/                 отчёты по этапам 0–13 + README-индекс
│   ├── ideas/                      идеи по поиску и рекомендациям
│   └── analis/                     UX/UI-анализ и макеты
├── .github/workflows/ci.yml        prisma validate → lint → typecheck → api:test → web:check → web:build
├── docker-compose.yml              postgres (pgvector:pg18) + minio
├── CONTRIBUTING.md                 правила слоёв, миграций, тестов, коммитов
└── README.md                       быстрый старт, демо, API, деплой
```

Назначение верхнеуровневых каталогов:

| Путь | Ответственность |
|---|---|
| `apps/api/src/modules` | бизнес-логика по доменам; изолированы друг от друга |
| `apps/api/src/shared/kernel` | техническая основа: конфиг, ошибки, транзакции, деньги, HTTP-обвязка, гарды |
| `apps/api/src/shared/database` | единственное место, где Prisma Client становится Nest-провайдером |
| `apps/api/prisma` | источник правды по данным; изменения — только через `migrate dev --create-only` |
| `apps/api/scripts` | идемпотентные операции над данными (сиды, backfill, rebuild, smoke) |
| `apps/api/test` | проверки, которым нужны БД, HTTP или фейки внешних систем |
| `apps/web/src/api` | типы ответов и по модулю на каждую группу эндпоинтов |
| `apps/web/src/app` | маршруты, layout, сессия, `QueryClient` |
| `apps/web/src/features` | страницы и логика по фичам; внутри `queries.ts` — хуки React Query |
| `docs` | вся документация; отчёты — в `docs/reports` и `docs/dev_stages` |

### 3.1. Точка входа и сборка приложения

`apps/api/src/main.ts` — 12 строк: загрузить `.env` (`dotenv/config`), поднять
`reflect-metadata`, прочитать конфиг через `loadConfig()` (падение на невалидном env —
до создания приложения), создать `AppModule`, применить `setupApp()` и слушать
`0.0.0.0:PORT` (по умолчанию 3000).

`apps/api/src/shared/kernel/web/setup-app.ts` задаёт порядок, важный для работы:

1. `setGlobalPrefix(API_PREFIX)` — все маршруты под `/api`;
2. `requestIdMiddleware` — `requestId` нужен фильтрам ошибок;
3. `cookieParser()` — cookie нужны гардам;
4. `enableCors({ origin: CORS_ORIGINS, credentials: true })` — иначе браузер молча не
   отправит cookie;
5. глобальные фильтры `UnknownExceptionFilter` + `DomainErrorFilter` (порядок вложенный:
   доменные ошибки превращаются в `{ code, message, details?, requestId }`);
6. `enableShutdownHooks()` — корректное закрытие Prisma и воркеров.

`apps/api/src/app.module.ts` — композиция: `AppConfigModule` (глобальный), `PrismaModule`
(глобальный), затем `HealthModule`, `UsersModule`, `IdentityModule`, `ShopsModule`,
`MediaModule`, `SearchModule`, `CatalogModule`, `CartModule`, `PaymentsModule`,
`OrdersModule`.

---

## 4. Слоение бэкенда

### 4.1. Одинаковый скелет у каждого модуля

```
apps/api/src/modules/<module>/
├── index.ts              ← ЕДИНСТВЕННЫЙ публичный контракт модуля (что можно импортировать)
├── <module>.module.ts    ← @Module: imports / controllers / providers / exports
├── domain/               ← бизнес-правила и абстракции; без Nest и без Prisma
│   ├── *.entity.ts       ← типы, инварианты, чистые функции
│   ├── *.repository.ts   ← abstract class — порт хранения
│   └── ports/*.ts        ← порты внешних систем (провайдеры, хранилища)
├── application/          ← сценарии: оркестрация домена и портов
│   ├── *.service.ts      ← публичный фасад модуля
│   ├── *.worker.ts       ← фоновые циклы (если нужны)
│   └── dto/*.ts          ← zod-схемы входа
├── infrastructure/       ← адаптеры: Prisma, S3, AI, sharp, fake-платёжки
│   └── prisma-*.repository.ts
└── presentation/         ← HTTP: контроллеры, cookie, маппинг ответов
```

| Слой | Что можно | Что нельзя |
|---|---|---|
| `domain` | чистые типы, инварианты, `DomainError`, порты | Nest, Prisma, `shared/database` |
| `application` | домен, свои порты, **публичные** API чужих модулей | Prisma Client, `shared/database` |
| `infrastructure` | Prisma Client, AWS SDK, sharp, внешние API | чужие схемы БД |
| `presentation` | Nest-контроллеры, гарды, DTO | бизнес-логика сверх маппинга |

### 4.2. Как это обеспечивается

**DI без утечки инфраструктуры.** Порт объявляется как `abstract class`, реализация —
`@Injectable()` в `infrastructure`, связывание — в модуле через `useExisting`:

```ts
// cart.module.ts (фрагмент)
providers: [
  PrismaCartRepository,
  { provide: CartRepository, useExisting: PrismaCartRepository },
],
```

Именно поэтому в `CONTRIBUTING.md` запрещён `@typescript-eslint/consistent-type-imports`:
`import type` в конструкторе стирает `design:paramtypes` и ломает DI Nest.

**Границы проверяются автоматически** (`apps/api/.dependency-cruiser.cjs`, шаг
`npm run depcruise` внутри `api:check`):

| Правило | Запрещает |
|---|---|
| `no-cross-module-internals` | импорт `modules/B/(domain\|application\|infrastructure\|presentation)` из `modules/A` |
| `no-circular` | циклические зависимости |
| `domain-is-pure` | зависимость `domain/` от `@nestjs/*` и `@prisma/*` |
| `prisma-not-in-domain-or-application` | импорт `shared/database` из `domain/` и `application/` |
| `prisma-client-only-in-infrastructure` | Prisma Client вне `shared/database` и `modules/*/infrastructure` |

Плюс отдельный тест `apps/api/src/modules/search/search-schema-isolation.spec.ts`:
runtime-SQL не должен содержать `"catalog".`, `"cart".`, `"orders".` вне модуля-владельца.

**Транзакции.** `shared/kernel/persistence/unit-of-work.ts` объявляет `UnitOfWork` и
непрозрачный `DbTransaction`; `shared/database/prisma-unit-of-work.ts` — единственное место,
где `DbTransaction` превращается в транзакцию Prisma:

```ts
run<T>(callback: (tx: DbTransaction) => Promise<T>): Promise<T> {
  return this.prisma.$transaction((tx) => callback(tx as unknown as DbTransaction));
}
```

Сервисы, которым нужна атомарность (`CheckoutService`, `OrderService`), принимают
`uow: UnitOfWork` и передают `tx` в публичные методы модулей-владельцев
(`catalog.commit(orderId, tx)`), поэтому кросс-модульные операции не требуют общей схемы.

**Ошибки и результат.** `DomainError` (код + сообщение + `details` + HTTP-статус) —
единственный способ «ожидаемо» провалиться; `Result<T, DomainError>` — когда ошибка
является частью бизнес-ответа (`catalog.reserve`). Фильтры превращают это в конверт
`{ code, message, details?, requestId }`, неизвестные исключения не раскрывают внутренности.

**Деньги.** `shared/kernel/money.ts`: `MoneyMinor`, `assertMinor`,
`splitOrderAmounts(itemsTotal, shipping, commissionRateBps)` — комиссия считается только
с товаров, поэтому `platformFeeMinor + sellerPayoutMinor === totalMinor` всегда.

**Конфиг.** `shared/kernel/config/index.ts` — одна zod-схема на всё окружение.
`loadConfig()` падает на старте, если нет `JWT_ACCESS_SECRET`/`DATABASE_URL`, а в
`NODE_ENV=production` с `PAYMENT_PROVIDER=fake` намеренно бросает
`FAKE_PAYMENTS_FORBIDDEN_IN_PRODUCTION`. Производные флаги (`isMediaConfigured`,
`isEmbeddingConfigured`, `isProduction`, приведение `"false"` → `false`) считаются один раз.
`process.env` читается только здесь и в `prisma.config.ts`.

---

## 5. Модули: кто за что отвечает

### 5.1. Обзор

| Модуль | Схема БД | Публичный API (`index.ts`) | HTTP-префикс | Импортирует модули |
|---|---|---|---|---|
| `identity` | `identity` | `AuthService`, `AccessTokenVerifier`, cookie-хелперы, типы | `/api/auth` | `users` (создаёт профиль) |
| `users` | `users` | `UsersService` | `/api/profile` | — |
| `shops` | `shops` | `ShopsService` | `/api/shops` | `identity` (выдать роль SELLER) |
| `media` | `media` | `MediaService` | `/api/media` | — (S3 через `shared`) |
| `catalog` | `catalog` | `CatalogService` (+ типы DTO/сущностей) | `/api/products`, `/api/categories`, `/api/seller/products` | `shops`, `media`, `search` |
| `search` | `search` | `SearchService`, `RecommendationService`, `SearchProjection`, `EmbeddingQueue/Worker`, порты | `/api/search`, `/api/products/:id/similar`, `/api/recommendations` | `platform`, `shops` |
| `cart` | `cart` | `CartService`, `MAX_CART_ITEM_QTY`, view-типы | `/api/cart` | `catalog`, `shops`, `search` |
| `platform` | `platform` | `PlatformSettingsService`, `IdempotencyService` | — (внутренний) | — |
| `payments` | `payments` | `PaymentProvider` (порт из `orders`), `FakePaymentProvider` | — (внутренний, `@Global`) | `orders` (только порт) |
| `orders` | `orders` | `CheckoutService`, `OrderService`, `OrderRepository`, `PaymentProvider`, типы | `/api/checkout`, `/api/orders`, `/api/seller/orders` | `cart`, `catalog`, `shops`, `platform`, `search` |
| `health` | — | `HealthService` | `/api/health` | — (глобальный `PrismaService`) |

Три модуля помечены `@Global()`, и на то есть причины, зафиксированные в коде:

- `identity` — `AccessTokenVerifier` нужен kernel-гардам в любом модуле; обычный импорт дал
  бы цикл, потому что `identity` сам создаёт профиль через `users`;
- `payments` — композиционный корень для платёжного адаптера: `orders` видит только порт,
  а подстановка `FakePaymentProvider` живёт здесь;
- `IdentityModule`, `PrismaModule`, `AppConfigModule` — инфраструктура, доступная везде.

### 5.2. `identity` — аккаунты, вход, токены

- **Схема:** `identity."Account"` (email уникален, `passwordHash` — argon2id, `status`),
  `identity."AccountRole"` (композитный PK `[accountId, role]`, роли `BUYER|SELLER|ADMIN`).
- **Сценарии:** `RegisterUseCase` (создать аккаунт + роль `BUYER` + профиль через `users`),
  `LoginUseCase` (проверить пароль, обновить `lastLoginAt`), `AuthService` (публичный фасад:
  `getAccount`, `grantRole`, `buildUser`, `issueToken`, `verifyToken`).
- **Порты:** `PasswordHasher` → `Argon2PasswordHasher`; `TokenIssuer` → `JoseTokenIssuer`.
- **Токен:** JWT в `httpOnly` cookie `access_token` (константа в
  `shared/kernel/web/auth/auth.constants.ts`), выставляется `presentation/auth-cookie.ts`.
- **Зачем порт-верификатор:** гарды (`AuthGuard`, `OptionalAuthGuard`) не знают, чем
  проверяется токен; `IdentityAccessTokenVerifier` дополнительно смотрит статус аккаунта и
  умеет различать `INVALID_TOKEN` и `ACCOUNT_BLOCKED`.
- **Инварианты в домене:** `email.ts`, `display-name.ts` — нормализация и валидация.

### 5.3. `users` — профиль

- **Схема:** `users."Profile"` (`accountId` уникален, `displayName`, `phone`, `avatarUrl`).
- **API:** `GET/PATCH /api/profile` под `AuthGuard`; `PATCH` принимает zod-схему
  `update-profile.dto.ts`.
- **Почему отдельный модуль:** `identity` отвечает за вход, `users` — за публичные данные
  человека; связь — по `accountId`, без FK между схемами.

### 5.4. `shops` — мастерская

- **Схема:** `shops."Shop"` (`ownerUserId` уникален, `slug` уникален, `status`
  `DRAFT|ACTIVE|SUSPENDED|CLOSED`, `isHidden`, `shippingPriceMinor`,
  `pickupAvailable`, контакты и адрес самовывоза).
- **Ключевые методы `ShopsService`:** `getShopBySlug` (витрина: `ACTIVE` и не скрытая, иначе
  `SHOP_NOT_FOUND`), `getMyShop`, `getShopsByIds`, `listActiveShopIds`,
  `createShop`, `updateMyShop`.
- **`listActiveShopIds()` — точка стыка с каталогом и поиском:** `catalog` и `search` не
  делают `JOIN` с чужой таблицей, а получают список id и фильтруют по нему.
- **Создание мастерской:** сначала выдаётся роль `SELLER` (безвредный «хвост» при сбое),
  затем создаётся магазин; после успеха `identity.buildUser` + `issueToken` перевыпускают
  cookie, чтобы в токене уже была новая роль.

### 5.5. `media` — файлы и картинки

- **Схемы:** `media."MediaAsset"` (владелец, `purpose`, `storageKey` исходника, статус
  `PENDING|UPLOADED|READY|FAILED|DELETED`, размеры, checksum),
  `media."MediaDerivative"` (webp-производные `full`/`card`/`thumb`, уникальность
  `[mediaId, kind]`), `media."MediaUsage"` (`ownerType`/`ownerId` — внешняя ссылка без FK,
  уникальность `[mediaId, ownerType, ownerId]`).
- **Поток загрузки (два шага):**
  1. `POST /api/media/uploads` → `createUploadIntent`: проверка размера, запись `PENDING`,
     presigned PUT в S3/MinIO (`MEDIA_UPLOAD_TTL_SECONDS`), ответ с `mediaId` и `uploadUrl`;
  2. `POST /api/media/:id/complete` → `completeUpload`: `head` объекта, скачивание,
     `sharp` (перекодирование, определение MIME по данным, а не по заголовку клиента),
     запись деривативов, статус `READY`, **удаление исходника** (в нём мог быть EXIF).
- **Публичные методы для `catalog`:** `getPublicUrls(ids)` → `Map<id, {full, card, thumb}>`,
  `syncProductMedia(ownerUserId, productId, mediaIds)` (проверка `READY` + владелец),
  `detachProductMedia`, `assertAttachable`, `delete` (запрет при `MEDIA_IN_USE`).
- **Без S3:** `requireBucket()` бросает `MEDIA_UNAVAILABLE` (503); воркер очистки в этом
  случае не стартует, а само приложение поднимается.
- **Воркер:** `MediaCleanupWorker` удаляет «зависшие» `PENDING` и `READY` без использований
  (`cleanupOrphans`), интервал и TTL — в конфиге.

### 5.6. `catalog` — товары, варианты, остатки, витрина

Самый крупный модуль: 2 сервиса, 3 репозитория, 3 контроллера.

- **Схема `catalog`:**
  `Category` (дерево через `parentId`, `path`, `depth`, `position`),
  `Product` (`shopId`+`slug` уникальны вместе, `status` `DRAFT|PUBLISHED|ARCHIVED`,
  `isHidden`, `publishedAt`, `priceFromMinor`, `salesCount`, массивы `materials`/`tags`,
  и три проекции картинок: `imageUrls`, `imageCardUrls`, `imageThumbUrls`),
  `ProductImage` (`mediaId` **или** `externalUrl`, `position`, `isCover`, `alt`),
  `ProductVariant` (`title`, `attributes` JSON, `priceMinor`, `stockQty` (`null` = безлимит),
  `reservedQty`, `version`, `isActive`),
  `StockReservation` (`orderId`+`orderItemId` без FK, `qty`, `status`
  `ACTIVE|COMMITTED|RELEASED|EXPIRED`, `expiresAt`),
  `StockMovement` (`delta`, `reason` `ORDER_PAID|ORDER_CANCELLED|MANUAL_ADJUSTMENT`).
- **Доменные правила отдельными файлами:** `price.ts` (проверка копеек), `slug.ts`
  (валидация + `MAX_VARIANTS_PER_ORDER_ITEM`), `listing-cursor.ts` (keyset-курсор: кодирование
  и декодирование с проверкой сортировки), `category.entity.ts` (`buildCategoryTree`),
  `product.entity.ts` (карточка листинга, снимок варианта).
- **`CatalogService` (публичный API, им пользуются `cart`, `orders`, `search`):**
  `listCategories()` (плюс best-effort обновление снимка категорий в `search`),
  `listProducts(query)` (курсор, фильтры, только активные мастерские через
  `shops.listActiveShopIds()`), `getProduct(shopSlug, slug)` (404 как у витрины),
  `getSellableVariants(ids)`, `reserve/commit/release/restock`,
  `releaseExpiredReservations()`, `refreshSearch(productIds)`.
- **`SellerCatalogService` (кабинет мастера):** `listProducts`, `createProduct`,
  `updateProduct`, `publishProduct`, `unpublishProduct`, `archiveProduct`, `restoreProduct`,
  `setProductVisibility`, `adjustStock` — каждая операция проверяет владельца и
  синхронизирует `search` и `media`.
- **Контроллеры:** `GET /api/products` (листинг), `GET /api/shops/:shopSlug/products/:slug`
  (карточка, `OptionalAuthGuard` — чтобы записать сигнал `VIEW`), `GET /api/categories`,
  `POST|PATCH /api/seller/products*` (`AuthGuard` + `RolesGuard` + `@Roles('SELLER')`).
- **Резервы как отдельный сценарий.** `reserve(items, tx?, ttlMs?)` проверяет количество и
  делегирует `StockRepository.reserve` (блокировка строк вариантов, проверка
  `stockQty - reservedQty`), возвращая `Result<productIds>`. `commit` списывает остаток и
  пишет `StockMovement` с `ORDER_PAID`, увеличивает `salesCount`; `release` снимает
  `ACTIVE`-резервы; `restock` возвращает остаток при отмене оплаченного заказа.
- **Проекция для поиска.** После стоковых команд вызывается
  `catalog.refreshSearch(productIds)` → `SearchProjection.apply(snapshot, { requestEmbedding: false })`.
  Ошибки проекции глушатся: остатки не должны падать из-за поиска (backfill восстановит).

### 5.7. `search` — векторы, поиск, «похожие», рекомендации

Модуль self-contained: документ, категории, сигналы и векторы живут в схеме `search`.

- **Схема `search`:**
  `ProductSearchDoc` (проекция товара: `title`, `slug`, `description`, `materials`, `tags`,
  `variants` JSON, готовый `document`, поля фильтров и сортировки, `imageCardUrls`/
  `imageThumbUrls`, `sourceHash`, `sourceVersion`),
  `SearchCategory` (`slug` PK, `path`, `name`),
  `UserProductSignal` (`inCart`, `ordered` — замена чтению `cart.*`/`orders.*`),
  `ProductEmbedding` (`Unsupported("vector(1024)")`, PK `[productId, model]`),
  `EmbeddingJob` (`dedupeKey = "text:{productId}"` уникален, `attempts`, `runAfter`),
  `UserInteraction` (`kind` `VIEW|CART|ORDER` — история для вкусового вектора).
- **`SearchProjection` — публичный вход для `catalog`:** `apply(snapshot, options)`
  собирает `document` (`domain/build-document.ts`), считает `sourceHash`
  (`domain/source-hash.ts` от документа, модели и размерности) и вызывает
  `SearchRepository.applyProjection`, который поднимает `sourceVersion` и при необходимости
  ставит `EmbeddingJob`. Так `catalog` не знает ни про pgvector, ни про модель.
- **`SearchService`:** `searchProducts(query)` — активные мастерские, путь категории, вектор
  запроса (таймаут 5 с); при `null` — `searchByText` (FTS) и `degraded: true` в ответе.
  `getSimilar(productId, limit)` — по **сохранённому** вектору без вызова модели, порог из
  `platform.PlatformSetting` (`similar_threshold`, по умолчанию 0.55).
- **`RecommendationService`:** `recordInteraction(s)` (VIEW/CART/ORDER, «выстрелил и
  забыл» — ошибка только логируется), `replaceCartSignals` (текущий набор корзины),
  `markOrdered`, `getRecommendations` (вкусовой вектор → при пустоте популярное с
  `degraded: true`).
- **`EmbeddingWorker`:** пачка 5 задач, опрос раз в 2 с, `runOnce()` для тестов; пропускает
  пересчёт, если `sourceHash` не изменился; проверяет размерность вектора; при ошибке —
  `scheduleRetry` по `nextRunAfter(attempts)`, после `MAX_EMBEDDING_ATTEMPTS` — `FAILED`;
  на старте восстанавливает «зависшие» `RUNNING` старше 10 минут.
- **`SearchSchemaGuard`:** на старте сравнивает `vector(N)` в БД с `EMBEDDING_DIMENSIONS` —
  расхождение лучше увидеть при запуске, чем получить векторы, которые никогда не найдутся.
- **`SearchMaintenanceWorker`:** TTL `UserInteraction` и завершённых `EmbeddingJob`.
- **Контроллеры:** `GET /api/search`, `GET /api/products/:productId/similar`,
  `GET /api/recommendations` (`AuthGuard`).

### 5.8. `cart` — корзина

- **Схема:** `Cart` (`userId` уникален, `currency`), `CartItem` (`productId`/`variantId`/
  `shopId` без FK, `qty`, снимки `titleSnapshot`/`variantTitleSnapshot`/
  `priceMinorSnapshot`/`coverUrlSnapshot`, `isAvailable`, уникальность `[cartId, variantId]`).
- **`CartService` (публичный API, используется `orders`):** `getCart`, `addItem`,
  `updateQty`, `removeItem`, `clear`, `getCheckoutCart`, `removeItems`.
- **Чтение всегда перепроверяет каталог:** `catalog.getSellableVariants` +
  `shops.getShopsByIds` → пересчёт `isAvailable`, патч изменившихся флагов в БД, итог
  `itemsTotalMinor` из снимков цен.
- **Снимки — не источник правды для оплаты:** `getCheckoutCart` отдаёт позиции «как есть», а
  `CheckoutService` заново читает цены, остатки и видимость мастерской.
- **Связь с рекомендациями:** после любого изменения вызывается `syncCartSignals` →
  `recommendations.replaceCartSignals(userId, productIds)`, чтобы `search` не читал `cart.*`.
- **Лимиты:** `MAX_CART_ITEM_QTY` (доменная константа) и проверка `availableQty`
  (`OUT_OF_STOCK` с `details`).

### 5.9. `platform` — настройки и идемпотентность

- **Схема:** `PlatformSetting` (`key` PK, `value` JSON — типизацию проверяет сервис),
  `IdempotencyRecord` (`scope`+`key` уникальны, `requestHash`, `response`, `statusCode`,
  `expiresAt`; `statusCode = 0` — «выполняется»).
- **`PlatformSettingsService.getNumber(key, fallback)`** — читает настройку без релиза;
  используется для `commission_rate_bps` и `similar_threshold`.
- **`IdempotencyService`:** `hash(payload)` (детерминированный хэш тела), `begin(scope, key,
  hash)` → `new | replay | in_progress`, `complete(recordId, status, response)`,
  `abort(recordId)`, `pruneExpired()`. Placeholder пишется в той же транзакции, что и заказ,
  поэтому «полуотменённого» ключа не бывает.
- Публичного HTTP API у модуля нет — только внутренние вызовы.

### 5.10. `payments` — заглушка платёжного провайдера

- **Схема:** `PaymentDeal` (`orderId` уникален, `provider`, `amountMinor`, `feeMinor`,
  `status` `ACTIVE|CLOSED|CANCELLED`), `Payment` (`dealId`, `providerPaymentId` уникален,
  `amountMinor`, `platformFeeMinor`, `sellerPayoutMinor`, `status`
  `CREATED|REQUIRES_ACTION|SUCCEEDED|FAILED|CANCELLED`, `confirmationUrl`).
- **Модуль `@Global`** и содержит только адаптер: `FakePaymentProvider` предоставляется как
  `PaymentProvider` (порт объявлен в `orders/domain/ports`). `orders` от инфраструктуры
  платежей не зависит.
- **Режимы из конфига:** `PAYMENT_FAKE_MODE=auto|manual` (сразу подтвердить или ждать
  страницу), `PAYMENT_FAKE_UI=dev|sbp` (какой экран показать). В проде `fake` запрещён на
  уровне конфига.

### 5.11. `orders` — checkout и жизненный цикл заказа

- **Схема:** `Checkout` (родитель: `buyerUserId`, `idempotencyRecordId` уникален,
  `totalMinor`, `status` `PENDING|COMPLETED|FAILED`, `expiresAt`),
  `Order` (по одной строке на мастерскую: `number` уникален, снимки сумм
  `itemsTotalMinor`/`shippingCostMinor`/`totalMinor`, `commissionRateBps`/`platformFeeMinor`/
  `sellerPayoutMinor`, способ получения и адрес, контакты покупателя и продавца, трек,
  даты этапов, `status` `PENDING_PAYMENT|PAID|SHIPPED|COMPLETED|CANCELLED|REFUNDED`),
  `OrderItem` (снимок: названия, атрибуты варианта, цена, `lineTotalMinor`, `leadTimeDays`),
  `OrderStatusHistory` (`fromStatus`/`toStatus`/`actorType`/`actorId`/`reason`/`meta`).
- **`CheckoutService.checkout` — самый сложный сценарий в проекте:**
  1. требуется `Idempotency-Key`, считается `requestHash`;
  2. `idempotency.begin('checkout', ...)` → `replay` возвращает сохранённый ответ (даже если
     корзина уже очищена), `in_progress` → `409`;
  3. `carts.getCheckoutCart` (снимок корзины, `CART_EMPTY`), `prepare()` — перечитать
     варианты и мастерские, проверить видимость, «нельзя купить у себя», способ получения,
     доступность и **совпадение цены** со снимком (`PRICE_CHANGED`);
  4. комиссия берётся из `PlatformSetting` (`commission_rate_bps`), суммы режет
     `splitOrderAmounts`;
  5. одна транзакция: `orders.nextNumber` → `createCheckout` (заказы + позиции) →
     `catalog.reserve(...)` (резерв остатков) → `completeCheckout`;
  6. после commit — `catalog.refreshSearch(productIds)`;
  7. по каждому заказу `paymentProvider.createPayment`; при `SUCCEEDED` — `markPaid`
     (переход в `PAID` + `catalog.commit` + сигналы рекомендаций) и удаление оплаченных
     позиций из корзины;
  8. `idempotency.complete(201, response)`; при сбое оплаты сохраняется ошибка, чтобы повтор
     с тем же ключом не создал второй checkout.
- **`OrderService`:** `listMy`, `listMyShop`, `getForBuyer`, `getForSeller`, `getForUser`
  (покупатель или владелец мастерской, иначе `404`), `pay` (только в `manual`-режиме, с
  `Idempotency-Key`), `cancel` (покупатель — неоплаченный, продавец — оплаченный с
  `restock` и refund-заглушкой), `ship` (трек обязателен для доставки), `complete`,
  `expirePending`, `releaseExpiredReservations`.
- **Разделение по контроллерам:** `POST /api/checkout`, `/api/orders*` (покупатель),
  `/api/seller/orders*` (`AuthGuard` + `RolesGuard` + `SELLER`).

### 5.12. `health`

- `GET /api/health` — liveness (`status`, `uptimeSeconds`), без БД;
- `GET /api/health/ready` — `SELECT 1` через Prisma, иначе `503` с `{ status: 'error',
  db: 'unreachable' }`.

---

## 6. Как модули взаимодействуют

### 6.1. Граф зависимостей

Стрелка `A → B` означает «модуль A импортирует публичный `index.ts` модуля B».

```mermaid
graph TD
  identity["identity (global)"] --> users["users"]
  shops["shops"] --> identity
  catalog["catalog"] --> shops
  catalog --> media["media"]
  catalog --> search["search"]
  cart["cart"] --> catalog
  cart --> shops
  cart --> search
  orders["orders"] --> cart
  orders --> catalog
  orders --> shops
  orders --> platform["platform"]
  orders --> search
  payments["payments (global)"] -.->|"реализует порт PaymentProvider"| orders
  search --> platform
  search --> shops
```

Граф намеренно ациклический: `identity` не знает про `shops`, `catalog` не знает про
`cart`/`orders`, `search` не знает про `cart`/`orders` (получает сигналы через свои
публичные методы). Единственная «обратная» связь — `payments`, который зависит только от
порта `PaymentProvider`, объявленного в `orders/domain/ports`.

### 6.2. Что именно используется на каждом ребре

| Из | В | Используется | Зачем |
|---|---|---|---|
| `shops` | `identity` | `AuthService.grantRole` / `buildUser` / `issueToken` | выдать `SELLER` и перевыпустить cookie |
| `catalog` | `shops` | `getShopBySlug`, `getShopsByIds`, `listActiveShopIds` | витрина и фильтр по активным мастерским |
| `catalog` | `media` | `getPublicUrls`, `syncProductMedia`, `detachProductMedia`, `assertAttachable` | галерея товара и проекции URL |
| `catalog` | `search` | `SearchProjection.apply` / `applyCategories` / `remove` | обновить проекцию товара и категорий |
| `cart` | `catalog` | `getSellableVariants` | актуальная цена, остаток, активность |
| `cart` | `shops` | `getShopsByIds` | видимость мастерской и условия доставки |
| `cart` | `search` | `RecommendationService.recordInteraction`, `replaceCartSignals` | сигналы интереса |
| `orders` | `cart` | `getCheckoutCart`, `removeItems` | снимок корзины и очистка оплаченного |
| `orders` | `catalog` | `getSellableVariants`, `reserve`, `commit`, `release`, `restock`, `refreshSearch` | цены, резервы, остатки |
| `orders` | `shops` | `getShopsByIds`, `getMyShop` | контакты продавца, доступ к заказам мастерской |
| `orders` | `platform` | `PlatformSettingsService.getNumber`, `IdempotencyService.*` | комиссия и идемпотентность |
| `orders` | `search` | `RecommendationService.recordInteractions`, `markOrdered` | сигналы покупки |
| `search` | `shops` | `listActiveShopIds` | не показывать товары скрытых мастерских |
| `search` | `platform` | `PlatformSettingsService.getNumber('similar_threshold')` | настраиваемый порог «похожих» |

### 6.3. Владение данными: кто что читает

| Данные | Владелец | Как получают остальные |
|---|---|---|
| Аккаунты и роли | `identity` | `AuthService` (методы) + JWT-claims через `AccessTokenVerifier` |
| Профиль | `users` | `UsersService` |
| Мастерские | `shops` | `ShopsService` (`getShopBySlug`, `getShopsByIds`, `listActiveShopIds`) |
| Файлы и деривативы | `media` | `MediaService` (`getPublicUrls` и т.п.) |
| Товары, варианты, остатки | `catalog` | `CatalogService` |
| Поисковый документ, категории, сигналы, векторы | `search` | `SearchProjection`, `RecommendationService`, `SearchService` |
| Корзина | `cart` | `CartService` |
| Заказы | `orders` | `OrderService` / `OrderRepository`, порт `PaymentProvider` |
| Платёжные записи | `payments` | только через порт `PaymentProvider` |
| Настройки и идемпотентность | `platform` | `PlatformSettingsService`, `IdempotencyService` |

Правило сформулировано в `CONTRIBUTING.md` (§7): «код не читает и не пишет чужие схемы»,
межмодульные ссылки — строки без FK (`ProductImage.mediaId`, `CartItem.productId`,
`Order.shopId`, `PaymentDeal.orderId`, `MediaUsage.ownerId`, `UserInteraction.userId`).
Владелец данных отдаёт **снимок** публичным портом, maintenance-воркеры живут в
модуле-владельце, а runtime-SQL не содержит префиксов чужих схем (это проверяет
`search-schema-isolation.spec.ts`).

### 6.4. Проекции: как «чужие» данные попадают в модуль

Три механизма, каждый — «владелец пишет своё, читатель читает своё»:

| Проекция | Владелец схемы | Кто обновляет | Публичный вход |
|---|---|---|---|
| `search."ProductSearchDoc"` | `search` | `catalog` при создании/правке/публикации товара и после стоковых команд | `SearchProjection.apply/remove` |
| `search."SearchCategory"` | `search` | `catalog.listCategories()` | `SearchProjection.applyCategories` |
| `search."UserProductSignal"` | `search` | `cart` (набор корзины), `orders` (оплата) | `RecommendationService.replaceCartSignals/markOrdered` |
| `media."MediaUsage"` | `media` | `catalog` при сохранении галереи | `MediaService.syncProductMedia/detachProductMedia` |
| `catalog.Product.imageUrls/imageCardUrls/imageThumbUrls` | `catalog` | `catalog` (читает URL из `media`) | `MediaService.getPublicUrls` |

Ключевая деталь: проекция обновляется **best effort** после основной операции. Если
`search` недоступен, остаток всё равно списывается, а расхождение лечится скриптами
`npm run search:rebuild` и `npm run embeddings:backfill`.

### 6.5. Сквозной сценарий 1: продавец публикует товар

1. **Файлы.** `ImageUploader` (`apps/web/src/features/seller`) → `POST /api/media/uploads`
   → presigned `PUT` прямо в MinIO/S3 → `POST /api/media/:id/complete`.
   `MediaService` скачивает объект, `sharp` делает `full/card/thumb` в webp, статус
   `READY`, исходник удаляется.
2. **Создание товара.** `POST /api/seller/products` → `SellerCatalogService.createProduct`:
   проверка мастерской владельца, `media.assertAttachable` (файлы `READY` и принадлежат
   продавцу), запись `Product` + `ProductVariant[]` + `ProductImage[]`, подстановка URL через
   `MediaService.getPublicUrls`, `media.syncProductMedia(...)` и
   `SearchProjection.apply(snapshot, { requestEmbedding: true })`.
3. **Проекция.** `SearchProjection` строит текст документа и `sourceHash`, пишет
   `ProductSearchDoc` и ставит `EmbeddingJob` (`dedupeKey = "text:{productId}"`).
4. **Вектор.** `EmbeddingWorker` забирает задачу (`FOR UPDATE SKIP LOCKED`), считает вектор
   через `EmbeddingProvider`, проверяет размерность и пишет `ProductEmbedding`; если хэш не
   изменился — задачу просто закрывает.
5. **Публикация.** `POST /api/seller/products/:id/publish` → статус `PUBLISHED`,
   `publishedAt`, повторная проекция. С этого момента товар виден в листинге (фильтр
   `PUBLISHED` + активная мастерская) и находится поиском.

### 6.6. Сквозной сценарий 2: checkout и оплата

```mermaid
sequenceDiagram
  autonumber
  participant W as web (SPA)
  participant O as orders.CheckoutService
  participant I as platform.Idempotency
  participant C as cart.CartService
  participant K as catalog.CatalogService
  participant P as payments.FakePaymentProvider
  participant S as search.RecommendationService

  W->>O: POST /api/checkout (Idempotency-Key)
  O->>I: begin('checkout', key, hash)
  I-->>O: new / replay / in_progress
  O->>C: getCheckoutCart(userId)
  C-->>O: снимок корзины
  O->>K: getSellableVariants + проверки
  O->>O: splitOrderAmounts (комиссия из platform)
  O->>K: reserve(items, tx, ttl)
  Note over O,K: одна транзакция: заказы + резервы
  O->>K: refreshSearch(productIds)
  O->>P: createPayment(order)
  P-->>O: SUCCEEDED / REQUIRES_ACTION
  O->>K: commit(orderId) при успехе
  O->>C: removeItems (оплаченные позиции)
  O->>S: recordInteractions(ORDER) + markOrdered
  O->>I: complete(201, response)
  O-->>W: { checkoutId, orders[] }
```

Что важно в этом сценарии:

- **ключ идемпотентности — первым шагом:** повтор после очистки корзины вернёт сохранённый
  ответ, а не `CART_EMPTY`;
- **проверка цены:** если цена варианта изменилась после добавления в корзину —
  `409 PRICE_CHANGED` со списком позиций;
- **резерв и заказы — одна транзакция;** оплата и проекция поиска — уже после commit, чтобы
  не держать транзакцию на время вызова внешней системы;
- **отмена/истечение:** `OrderExpiryWorker` раз в минуту отменяет просроченные
  `PENDING_PAYMENT` (снимает резервы, отменяет платёж) и чистит истёкшие ключи.

### 6.7. Фоновые процессы

Все воркеры — Nest-провайдеры внутри процесса API, с `timer.unref()`, чтобы не держать
процесс живым в тестах и CLI.

| Воркер | Модуль | Период | Что делает | Флаг включения |
|---|---|---|---|---|
| `EmbeddingWorker` | `search` | 2 с (пачка 5) | пересчёт векторов, восстановление «зависших» `RUNNING` | `EMBEDDING_WORKER_ENABLED` |
| `SearchMaintenanceWorker` | `search` | `MAINTENANCE_INTERVAL_MINUTES` | TTL сигналов и завершённых задач | `SEARCH_MAINTENANCE_WORKER_ENABLED` |
| `MediaCleanupWorker` | `media` | `MEDIA_CLEANUP_INTERVAL_MINUTES` | удаление брошенных `PENDING` и осиротевших `READY` | `MEDIA_CLEANUP_WORKER_ENABLED` (+ нужен S3) |
| `OrderExpiryWorker` | `orders` | 60 с | отмена просроченных заказов, осиротевшие резервы, `pruneExpired` ключей | `PAYMENT_EXPIRY_WORKER_ENABLED` |
| `OrderMaintenanceWorker` | `orders` | `MAINTENANCE_INTERVAL_MINUTES` | удаление `Checkout` без заказов | `ORDER_MAINTENANCE_WORKER_ENABLED` |

### 6.8. Порядок инициализации и предстартовые проверки

При старте `AppModule` поднимает провайдеры, после чего срабатывают `onModuleInit`:

1. `AppConfigModule` — `loadConfig()` (ошибка конфига валит процесс до открытия порта);
2. `PrismaService` — `$connect()`;
3. `SearchSchemaGuard` — сверка `vector(N)` с `EMBEDDING_DIMENSIONS`;
4. `EmbeddingWorker` — проверка `isEmbeddingConfigured`, восстановление задач;
5. остальные воркеры — по флагам из конфига.

На остановке (`enableShutdownHooks`) вызываются `onModuleDestroy` (таймеры гасятся) и
`$disconnect()`.

---

## 7. Модель данных

### 7.1. Обзор

- **10 схем PostgreSQL:** `identity`, `users`, `shops`, `catalog`, `media`, `cart`,
  `orders`, `payments`, `search`, `platform` — объявлены в `prisma/schema/base.prisma`
  (`datasource.schemas`) и созданы миграциями.
- **29 моделей и 15 enum.** Имя схемы закреплено за модулем: `@@schema("catalog")` и т.д.
- **Prisma Client генерируется в `src/generated/prisma`** (`provider = "prisma-client"`,
  `moduleFormat = "esm"`, `generatedFileExtension = "ts"`), поэтому импорт `@prisma/client`
  в коде приложения запрещён (проверяет depcruise).
- **Клиент подключается через драйвер** `@prisma/adapter-pg` (`PrismaPg`) к `DATABASE_URL`.

| Схема | Модели | Назначение |
|---|---|---|
| `identity` | `Account`, `AccountRole` | вход, роли `BUYER\|SELLER\|ADMIN`, argon2id-хеш пароля |
| `users` | `Profile` | имя, телефон, аватар |
| `shops` | `Shop` | мастерская: slug, статус, доставка, самовывоз, контакты |
| `catalog` | `Category`, `Product`, `ProductImage`, `ProductVariant`, `StockReservation`, `StockMovement` | каталог, галерея, варианты, остатки, резервы, движения склада |
| `media` | `MediaAsset`, `MediaDerivative`, `MediaUsage` | исходники, webp-производные, где файл используется |
| `cart` | `Cart`, `CartItem` | корзина и её снимки |
| `orders` | `Checkout`, `Order`, `OrderItem`, `OrderStatusHistory` | оформление, заказы по мастерским, позиции, история статусов |
| `payments` | `PaymentDeal`, `Payment` | сделка и платежи (заглушка `fake`) |
| `search` | `ProductSearchDoc`, `SearchCategory`, `UserProductSignal`, `ProductEmbedding`, `EmbeddingJob`, `UserInteraction` | проекция товара, категории, сигналы, векторы, задачи, история |
| `platform` | `PlatformSetting`, `IdempotencyRecord` | настройки без релиза и идемпотентность HTTP |

### 7.2. Главные связи внутри схем

- `Account 1—N AccountRole` (композитный PK `[accountId, role]`, `onDelete: Cascade`).
- `Category` — самоссылающееся дерево (`parentId`, `onDelete: Restrict`); `Product` ссылается
  на `Category` (`Restrict`), `ProductImage` и `ProductVariant` — на `Product` (`Cascade`).
- `ProductVariant 1—N StockReservation/StockMovement` (`Restrict` — историю нельзя потерять).
- `MediaAsset 1—N MediaDerivative` и `MediaUsage` (`Cascade`); `MediaUsage` уникален по
  `[mediaId, ownerType, ownerId]`.
- `Checkout 1—N Order` (`Restrict` — заказы не удаляются вместе с checkout),
  `Order 1—N OrderItem/OrderStatusHistory` (`Cascade`).
- `PaymentDeal 1—N Payment` (`Restrict`), `PaymentDeal.orderId` — уникален.
- Внешние ключи **только внутри своей схемы**. Все межсхемные ссылки — строки без FK
  (`Product.shopId`, `CartItem.variantId`, `Order.buyerUserId`, `Payment.orderId`,
  `MediaUsage.ownerId`, `UserInteraction.userId` и т.д.).

### 7.3. Ограничения, которые держат бизнес-правила в БД

Часть правил продублирована SQL-ом, чтобы некорректные данные не появлялись даже в обход
кода (`CONTRIBUTING.md`: `prisma db push` запрещён, ручные CHECK и частичные индексы
обязательны):

| Схема | Ограничение | Смысл |
|---|---|---|
| `identity` | `Account_email_format_chk` (regex) | email уже нормализован до записи |
| `shops` | `Shop_slug_format_chk` `^[a-z0-9-]{3,60}$`, `Shop_shippingPrice_nonneg_chk` | slug для витрины, доставка не отрицательна |
| `catalog` | `Product_priceFromMinor_positive_chk`, `Product_slug_format_chk` `^[a-z0-9-]{3,120}$`, `Product_leadTimeDays_range_chk` | цена, slug и срок изготовления товара |
| `catalog` | `ProductVariant_priceMinor_positive_chk`, `ProductVariant_stockQty_nonneg_chk`, `ProductVariant_version_positive_chk` | цена варианта, остаток, версия |
| `catalog` | `ProductVariant_reservedQty_range_chk` (`reservedQty <= stockQty`) | нельзя зарезервировать больше, чем есть |
| `catalog` | `ProductVariant_mto_no_reserve_chk` (`stockQty IS NOT NULL OR reservedQty = 0`) | у безлимитного варианта нет резервов |
| `catalog` | `ProductImage_target_chk` (ровно один из `mediaId`/`externalUrl`), `ProductImage_position_nonneg_chk` | у картинки один источник |
| `catalog` | индексы `ProductVariant_productId_default_uidx`, `ProductImage_productId_cover_uidx` (partial unique) | один вариант «по умолчанию» и одна обложка |
| `cart` | `CartItem_qty_range_chk` (1–10), `CartItem_price_positive_chk` | лимиты корзины |
| `orders` | `Order_total_sum_chk` (`totalMinor = itemsTotalMinor + shippingCostMinor`), `Order_amounts_nonneg_chk` | сумма всегда сходится |
| `orders` | `Order_payout_split_chk` (`platformFeeMinor + sellerPayoutMinor = totalMinor`) | деньги не «теряются» при дележе |
| `orders` | `Order_commissionRateBps_range_chk` (0…10000), `OrderItem_lineTotal_chk` (`unitPrice*qty`) | комиссия и построчные суммы |
| `orders` | `Order_tracking_when_shipped_chk` (`status <> 'SHIPPED' OR trackingNumber IS NOT NULL OR isPickupSnapshot`) | доставку нельзя отправить без трека |
| `orders` | `Order_pickup_no_address_chk` | у самовывоза нет адреса доставки |
| `orders` | `OrderItem_qty_range_chk`, `OrderItem_unitPrice_positive_chk` | лимиты позиции |
| `payments` | `PaymentDeal_amount_positive_chk`, `PaymentDeal_fee_range_chk` (fee < amount), `Payment_amount_positive_chk`, `Payment_split_chk` | суммы платежа и комиссии |
| `media` | `MediaAsset_size_positive_chk`, `MediaAsset_mime_format_chk`, `MediaAsset_dimensions_positive_chk`, `MediaDerivative_size_positive_chk`, `MediaDerivative_dimensions_positive_chk` | метаданные файлов и деривативов |

Индексы под сценарии: `StockReservation(status, expiresAt)` — для освобождения просроченных,
`IdempotencyRecord(expiresAt)` — для очистки, `EmbeddingJob(status, runAfter)` — для воркера,
`Order(buyerUserId, status, createdAt)` / `Order(shopId, status, createdAt)` — для списков,
FTS-индекс `ProductSearchDoc_document_fts_idx` (`GIN (to_tsvector('russian', "document"))`).

### 7.4. Перечисления (15)

| Схема | Enum | Значения |
|---|---|---|
| `identity` | `AccountStatus` / `Role` | `ACTIVE, BLOCKED, DELETED` / `BUYER, SELLER, ADMIN` |
| `shops` | `ShopStatus` | `DRAFT, ACTIVE, SUSPENDED, CLOSED` |
| `catalog` | `ProductStatus` | `DRAFT, PUBLISHED, ARCHIVED` |
| `catalog` | `ReservationStatus` | `ACTIVE, COMMITTED, RELEASED, EXPIRED` |
| `catalog` | `StockMovementReason` | `ORDER_PAID, ORDER_CANCELLED, MANUAL_ADJUSTMENT` |
| `media` | `MediaStatus` / `MediaPurpose` | `PENDING, UPLOADED, READY, FAILED, DELETED` / `PRODUCT` |
| `orders` | `OrderStatus` | `PENDING_PAYMENT, PAID, SHIPPED, COMPLETED, CANCELLED, REFUNDED` |
| `orders` | `CheckoutStatus` / `ActorType` | `PENDING, COMPLETED, FAILED` / `BUYER, SELLER, ADMIN, SYSTEM` |
| `payments` | `PaymentDealStatus` / `PaymentStatus` | `ACTIVE, CLOSED, CANCELLED` / `CREATED, REQUIRES_ACTION, SUCCEEDED, FAILED, CANCELLED` |
| `search` | `EmbeddingJobStatus` / `InteractionKind` | `PENDING, RUNNING, DONE, FAILED` / `VIEW, CART, ORDER` |

### 7.5. История миграций (15)

| № | Миграция | Что добавила |
|---|---|---|
| 1 | `20261124215801_init` | `CREATE EXTENSION vector`, 9 схем (`media` появится позже), последовательность `orders.order_number_seq` |
| 2 | `20261124230420_identity_users_shops` | `identity.Account/AccountRole`, `users.Profile`, `shops.Shop` + CHECK формата email/slug |
| 3 | `20261124232930_catalog_products` | `catalog.Category/Product/ProductVariant/ProductImage` + CHECK цен, остатков, один default-вариант |
| 4 | `20261125025709_media_assets_product_images` | схема `media`: `MediaAsset`, `MediaDerivative`; связь `ProductImage` |
| 5 | `20261125092319_search_embeddings` | `search.ProductEmbedding`, `search.EmbeddingJob` |
| 6 | `20261125135131_platform_settings_and_fts` | `platform.PlatformSetting` + FTS-индекс по документу |
| 7 | `20261125161000_tune_similar_threshold` | значение `similar_threshold = 0.55` (по живому прогону) |
| 8 | `20261125173824_embeddings_1024` | `vector(2048) → vector(1024)`, очистка и постановка задач всем опубликованным товарам |
| 9 | `20261125175824_cart` | `cart.Cart/CartItem` + лимиты количества и цены |
| 10 | `20261125185307_orders_payments_idempotency` | `orders.*`, `payments.*`, `platform.IdempotencyRecord` + CHECK сумм и трека |
| 11 | `20261125194224_recommendations` | `search.UserInteraction`, `search.UserProductSignal` |
| 12 | `20261126120000_identity_password` | `Account.passwordHash` (Gate 0 — парольный вход) |
| 13 | `20261130034247_media_usage_and_image_derivatives` | `media.MediaUsage`, проекции картинок в `catalog.Product` |
| 14 | `20261130052535_search_self_contained` | `search.ProductSearchDoc` (описание, теги, варианты, `sourceVersion`), `SearchCategory`, `UserProductSignal` |
| 15 | `20261130053646_search_category_title` | `categoryTitle` в `ProductSearchDoc` |

Правила работы с миграциями (`CONTRIBUTING.md`): создавать `migrate dev --create-only` и
править **свою** миграцию; `prisma db push` запрещён (сносит CHECK и частичные индексы);
уже применённые миграции не редактируются; изменения схемы сопровождаются
`prisma:generate`, `prisma:validate` и `prisma migrate diff`.

---

## 8. HTTP API

Все маршруты живут под глобальным префиксом `API_PREFIX` (по умолчанию `/api`).
Вход — `httpOnly` cookie `access_token`; `AuthGuard` читает её, проверяет подпись через
`AccessTokenVerifier` и кладёт `principal` в запрос. Полный контракт — `docs/API.md`.

### 8.1. Публичные (без входа)

| Метод | Путь | Контроллер | Что делает |
|---|---|---|---|
| `GET` | `/api/health` | `health` | liveness: `{ status, uptimeSeconds }` |
| `GET` | `/api/health/ready` | `health` | `SELECT 1`, иначе `503` |
| `GET` | `/api/categories` | `catalog` | дерево категорий (`buildCategoryTree`) |
| `GET` | `/api/products` | `catalog` | листинг: `category`, `tags` (CSV, OR), `sort=new\|price_asc\|price_desc`, `shop`, `minPriceMinor`, `maxPriceMinor`, `inStock`, `limit`, `cursor` |
| `GET` | `/api/shops/:slug` | `shops` | витрина мастерской |
| `GET` | `/api/shops/:shopSlug/products/:slug` | `catalog` | карточка товара (`OptionalAuthGuard` — пишет сигнал `VIEW`) |
| `GET` | `/api/search` | `search` | `q`, `category`, цены, `inStock`, `limit`; ответ содержит `degraded` |
| `GET` | `/api/products/:productId/similar` | `search` | «похожие» по сохранённому вектору |

### 8.2. Аутентификация и профиль

| Метод | Путь | Гард | Код | Примечание |
|---|---|---|---|---|
| `POST` | `/api/auth/register` | — | 201 | создаёт аккаунт, роль `BUYER`, профиль, ставит cookie |
| `POST` | `/api/auth/login` | — | 200 | argon2id-проверка, `lastLoginAt` |
| `POST` | `/api/auth/logout` | — | 204 | очищает cookie |
| `GET` | `/api/auth/me` | `AuthGuard` | 200 | источник правды о сессии для фронта |
| `GET` | `/api/profile` | `AuthGuard` | 200 | профиль |
| `PATCH` | `/api/profile` | `AuthGuard` | 200 | имя, телефон, аватар |

### 8.3. Мастерская и кабинет продавца

| Метод | Путь | Гард | Примечание |
|---|---|---|---|
| `POST` | `/api/shops` | `AuthGuard` | создать мастерскую, выдать `SELLER`, перевыпустить cookie |
| `GET` | `/api/shops/me` | `AuthGuard` | моя мастерская |
| `PATCH` | `/api/shops/me` | `AuthGuard` + `RolesGuard` + `SELLER` | настройки, доставка, контакты |
| `GET` | `/api/seller/products` | `SELLER` | все товары мастерской |
| `POST` | `/api/seller/products` | `SELLER` | создать (галерея `mediaIds` или внешние URL) |
| `PATCH` | `/api/seller/products/:id` | `SELLER` | правка полей и вариантов |
| `POST` | `/api/seller/products/:id/publish` | `SELLER` | `PUBLISHED` + `publishedAt` |
| `POST` | `/api/seller/products/:id/unpublish` | `SELLER` | снять с публикации |
| `POST` | `/api/seller/products/:id/archive` | `SELLER` | архив |
| `POST` | `/api/seller/products/:id/restore` | `SELLER` | вернуть из архива |
| `PATCH` | `/api/seller/products/:id/visibility` | `SELLER` | `isHidden` |
| `PATCH` | `/api/seller/products/:id/variants/:variantId/stock` | `SELLER` | ручная корректировка остатка (`MANUAL_ADJUSTMENT`) |
| `GET` | `/api/seller/orders` | `SELLER` | заказы мастерской |
| `GET` | `/api/seller/orders/:id` | `SELLER` | один заказ мастерской |
| `POST` | `/api/seller/orders/:id/ship` | `SELLER` | отправка (`carrierName`, `trackingNumber`) |
| `POST` | `/api/seller/orders/:id/cancel` | `SELLER` | отмена оплаченного заказа + `restock` |

### 8.4. Медиа, корзина, checkout, заказы

| Метод | Путь | Гард | Код | Примечание |
|---|---|---|---|---|
| `POST` | `/api/media/uploads` | `AuthGuard` | 201 | `{ contentType, sizeBytes }` → `{ mediaId, uploadUrl, expiresAt }` |
| `POST` | `/api/media/:id/complete` | `AuthGuard` | 200 | `sharp` → webp `full/card/thumb`, статус `READY` |
| `DELETE` | `/api/media/:id` | `AuthGuard` | 204 | запрещено, если файл привязан (`MEDIA_IN_USE`) |
| `GET` | `/api/cart` | `AuthGuard` | 200 | корзина с актуальной доступностью |
| `POST` | `/api/cart/items` | `AuthGuard` | 200 | `{ variantId, qty }` |
| `PATCH` | `/api/cart/items/:itemId` | `AuthGuard` | 200 | `{ qty }`, проверка остатка |
| `DELETE` | `/api/cart/items/:itemId` | `AuthGuard` | 200 | удалить позицию |
| `DELETE` | `/api/cart` | `AuthGuard` | 204 | очистить корзину |
| `POST` | `/api/checkout` | `AuthGuard` | 201 | **обязателен `Idempotency-Key`** |
| `GET` | `/api/orders` | `AuthGuard` | 200 | мои заказы |
| `GET` | `/api/orders/:id` | `AuthGuard` | 200 | заказ: покупатель или владелец мастерской |
| `POST` | `/api/orders/:id/pay` | `AuthGuard` | 200 | только в `PAYMENT_FAKE_MODE=manual`, **`Idempotency-Key`** |
| `POST` | `/api/orders/:id/complete` | `AuthGuard` | 200 | подтверждение получения (из `SHIPPED`) |
| `POST` | `/api/orders/:id/cancel` | `AuthGuard` | 200 | покупатель — неоплаченный, продавец — оплаченный |
| `GET` | `/api/recommendations` | `AuthGuard` | 200 | персональная выдача, `degraded` |

### 8.5. Валидация, ошибки, наблюдаемость

- **Валидация — zod-схемами** через `ZodValidationPipe` (`dto/*.ts`). Ошибка превращается в
  `VALIDATION_ERROR` семейства *validation* (HTTP **422**) с `details.issues[]` — клиент
  получает то же тело, что и на доменных ошибках.
- **Конверт ошибки:** `{ code, message, details?, requestId }`. `DomainError` несёт и код, и
  HTTP-статус, поэтому контроллеры не дублируют маппинг:

| Фабрика | Статус |
|---|---|
| `DomainError.validation` | 422 |
| `DomainError.unauthorized` | 401 |
| `DomainError.forbidden` | 403 |
| `DomainError.notFound` | 404 |
| `DomainError.conflict` | 409 |
| `DomainError.precondition` | 412 |
| `new DomainError(..., 400/413/503)` | явные случаи: `VALIDATION_ERROR` поиска, `MEDIA_TOO_LARGE`, `MEDIA_UNAVAILABLE` |

- **`requestId`** приходит из заголовка `x-request-id` (если он безопасного формата) или
  генерируется и возвращается в ответе и в теле ошибки — по нему ищут лог.
- **Приватность:** чужие ресурсы отвечают `404`, а не `403` (`MEDIA_NOT_FOUND`,
  `ORDER_NOT_FOUND`) — id не подтверждается посторонним.
- **Идемпотентность:** `POST /api/checkout` и `POST /api/orders/:id/pay` требуют
  `Idempotency-Key`; повтор с тем же ключом возвращает сохранённый ответ, параллельный
  повтор во время выполнения получает `409 IDEMPOTENCY_IN_PROGRESS`.

---

## 9. Ключевые механики

### 9.1. Конфигурация и «падать рано»

Одна zod-схема (`shared/kernel/config`) описывает ~45 переменных: окружение, БД, JWT, CORS,
cookie, платёжную заглушку, эмбеддинги, S3, ретеншены maintenance. Что важно:

- отсутствие `DATABASE_URL` или секрета JWT — падение до открытия порта;
- `PAYMENT_PROVIDER=fake` в `NODE_ENV=production` — намеренное исключение
  `FAKE_PAYMENTS_FORBIDDEN_IN_PRODUCTION`;
- производные флаги считаются один раз: `isProduction`, `isMediaConfigured`,
  `isEmbeddingConfigured`, `COOKIE_SECURE` (по умолчанию `true` в проде);
- группы S3/AI опциональны: приложение стартует без них и деградирует по своим правилам.

### 9.2. Остатки: резерв → списание → возврат

| Шаг | Метод | Что происходит в БД |
|---|---|---|
| Резерв при checkout | `CatalogService.reserve` | `StockReservation(ACTIVE)` + рост `ProductVariant.reservedQty`, проверка `stockQty - reservedQty >= qty` |
| Оплата | `commit` | резерв → `COMMITTED`, `stockQty -= qty`, `reservedQty -= qty`, `StockMovement(ORDER_PAID)`, `salesCount += 1` |
| Отмена/истечение | `release` | резерв → `RELEASED`, `reservedQty -= qty` |
| Отмена оплаченного | `restock` | `stockQty += qty`, `StockMovement(ORDER_CANCELLED)`, `salesCount -= 1` |
| Ручная правка | `adjustStock` | `StockMovement(MANUAL_ADJUSTMENT)` + новая `version` |
| Страховка | `releaseExpiredReservations` | закрывает просроченные `ACTIVE`-резервы, оставшиеся после сбоя |

Инварианты: `reservedQty <= stockQty` и «у безлимитного варианта нет резервов» держит БД
(раздел 7.3); `null` в `stockQty` означает изготовление на заказ.

### 9.3. Деньги и комиссия

`splitOrderAmounts(itemsTotalMinor, shippingCostMinor, commissionRateBps)`:
`total = items + shipping`, `platformFee = floor(items * bps / 10_000)` (комиссия **только с
товаров**, не с доставки), `sellerPayout = total - platformFee`. Ставка берётся из
`PlatformSetting('commission_rate_bps')` с фолбэком `COMMISSION_RATE_BPS` (по умолчанию
1000 bps = 10 %) и сохраняется снимком в заказе — будущие изменения настройки не меняют
уже оформленные заказы.

### 9.4. Поиск: вектор, деградация, «похожие»

1. **Документ** собирается из снимка товара (`build-document.ts`) и хэшируется
   (`source-hash.ts`) вместе с моделью и размерностью.
2. **Вектор** считается воркером, а не в запросе: пересчёт только при смене `sourceHash`.
3. **Запрос:** вектор запроса с таймаутом 5 с; ошибка/таймаут → FTS
   (`to_tsvector('russian', document)`) и `degraded: true` в ответе.
4. **«Похожие»** — по сохранённому вектору товара с порогом из
   `PlatformSetting('similar_threshold')` (0.55), только `inStock` и активные мастерские.
5. **Рекомендации** — вкусовой вектор из `UserInteraction` (+ текущая корзина/заказы через
   `UserProductSignal`), при пустоте — популярное с `degraded: true`.

### 9.5. Аутентификация, роли, гарды

| Компонент | Файл | Роль |
|---|---|---|
| `AccessTokenVerifier` | `shared/kernel/web/auth/principal.ts` + реализация в `identity` | абстракция проверки токена |
| `AuthGuard` | `shared/kernel/web/auth/auth.guard.ts` | обязательный вход: нет cookie → `UNAUTHORIZED`, битый токен → `INVALID_TOKEN`, блокировка → `ACCOUNT_BLOCKED` |
| `OptionalAuthGuard` | там же | «вход если есть» — публичная карточка пишет `VIEW` для авторизованного |
| `RolesGuard` + `@Roles` | там же | проверка ролей из `principal` |
| `@CurrentPrincipal` | там же | достаёт `principal` в контроллере |

Cookie ставится и снимается в `identity/presentation/auth-cookie.ts` (`httpOnly`,
`SameSite=Lax`, `secure` в проде, опциональный `COOKIE_DOMAIN`). Refresh-токена пока нет:
поля `JWT_REFRESH_*` зарезервированы в конфиге под Gate 2.

### 9.6. Идемпотентность (checkout и оплата)

1. `Idempotency-Key` обязателен, тело хэшируется (`IdempotencyService.hash`).
2. `begin(scope, key, hash)` вставляет запись со `statusCode = 0` («выполняется») и отдаёт
   `new` / `replay` / `in_progress`.
3. `replay` возвращает сохранённый ответ (включая ошибку — повтор упавшего checkout не
   притворяется успешным); `in_progress` → `409`.
4. `complete(recordId, status, body)` фиксирует ответ, `abort(recordId)` удаляет placeholder,
   если операция упала до создания заказов.
5. `OrderExpiryWorker` вызывает `pruneExpired()` — таблица не растёт бесконечно
   (`IdempotencyRecord(expiresAt)`).

### 9.7. Медиа-пайплайн

```
клиент → POST /media/uploads → presigned PUT (MinIO/S3) → POST /media/:id/complete
                                                        ↓
                          head + get исходника → sharp → webp full/card/thumb
                                                        ↓
                          MediaDerivative[] + status READY + удаление исходника
                                                        ↓
                 catalog: MediaService.getPublicUrls → Product.image*Urls проекции
```

Почему так, а не «загрузка через API»: файл не идёт через Node (память и таймауты), а
валидация выполняется на `complete` — `sharp` определяет реальный формат по данным, а не по
заголовку клиента; исходник удаляется, чтобы не раздавать EXIF. Проекции
`imageUrls`/`imageCardUrls`/`imageThumbUrls` в `Product` избавляют витрину от JOIN с `media`.

### 9.8. Согласованность и восстановление

- обновление проекций — **best effort** после основной операции;
- штатные «лекарства» — скрипты `apps/api/scripts`:
  `search-rebuild.mjs` (пересобрать документы), `embeddings-backfill.mjs`,
  `embeddings-status.mjs` (сколько задач в каком статусе), `media-init.mjs` (бакет и политика),
  `seed-categories.mjs`, `seed-demo.mjs`, `smoke-stage1.mjs`, `smoke-stage2.mjs`;
- воркеры сами восстанавливают «подвисшие» состояния: `RUNNING` старше 10 минут возвращается
  в очередь, просроченные резервы освобождаются, истёкшие ключи идемпотентности удаляются.

---

## 10. Frontend

### 10.1. Слои

```
apps/web/src/
├── api/         клиент fetch + типы ответов + модуль на группу эндпоинтов
├── app/         маршруты (App), layout (AppLayout), сессия, query-client, RequireAuth
├── features/    auth, cart, catalog, product, search, recommendations, shop, profile,
│                seller, orders, not-found — страницы + queries.ts
├── lib/         money.ts (копейки ↔ рубли), date.ts (isNewProduct)
├── ui/          Logo, Chip, Badge, PageState
└── test/        setup для Testing Library
```

- **`api/client.ts`** — единственная точка `fetch`: `credentials: 'include'` (токен в
  `httpOnly` cookie), префикс `/api`, разбор конверта ошибки в `ApiError` (`status`, `code`,
  `details`), `204` → `undefined`, сеть недоступна → `NETWORK_ERROR`.
- **`api/types.ts`** — типы ответов, написанные вручную (OpenAPI в MVP нет): при изменении
  ответа бэкенда правится и здесь.
- **`app/session.ts`** — `useSession()` (`GET /auth/me`), `useLogin`, `useRegister`,
  `useLogout`; мутации инвалидируют `['session']` и `['cart']`. Cookie из JS не читается —
  это единственный источник правды о входе.
- **`app/RequireAuth.tsx`** — обёртка маршрута: пока сессия грузится — состояние загрузки,
  без входа — редирект на `/login`.
- **`features/*/queries.ts`** — хуки React Query на каждую фичу (ключи, `queryFn`,
  инвалидации); компоненты не вызывают `fetch` напрямую.
- **`app/query-client.ts`** — общий `QueryClient` (ретраи, `staleTime`) в одном месте.

### 10.2. Маршруты и их API

| Путь | Страница | API |
|---|---|---|
| `/` | витрина: hero, рейл категорий, коллекции, фильтры, сортировка, «показать ещё», «для вас» | `GET /api/categories`, `/api/products`, `/api/recommendations` |
| `/shops/:shopSlug` | витрина мастерской | `GET /api/shops/:slug`, `/api/products?shop=` |
| `/shops/:shopSlug/products/:productSlug` | карточка товара, варианты, «похожие» | `GET /api/shops/:shopSlug/products/:slug` |
| `/login`, `/register` | вход и регистрация | `POST /api/auth/login` / `register` |
| `/cart` | корзина: группировка по мастерским, количество, удаление | `GET /api/cart`, `POST/PATCH/DELETE /api/cart*` |
| `/checkout` | контакты, доставка по мастерским, итог | `POST /api/checkout` (+ `Idempotency-Key`) |
| `/orders`, `/orders/:id` | список и карточка заказа, история, действия | `GET /api/orders*`, `POST .../complete` и `.../cancel` |
| `/seller/orders` | заказы мастерской, отправка | `GET /api/seller/orders`, `POST .../ship` и `.../cancel` |
| `/pay/sbp/:orderId`, `/dev/pay/:orderId` | демо-оплата (СБП / отладка) | `POST /api/orders/:id/pay` |
| `/profile` | имя, телефон, аватар | `GET/PATCH /api/profile` |
| `/seller` | мастерская, товары, публикация, остатки, настройки | `/api/shops*`, `/api/seller/products*`, `/api/media*` |

Приватные маршруты (`/cart`, `/checkout`, `/orders*`, `/seller*`, `/profile`, `/pay/*`,
`/dev/pay/*`) завёрнуты в `<RequireAuth>`.

### 10.3. Состояние и стиль

- **Состояние в URL:** каталог хранит фильтры, сортировку и категорию в query-параметрах —
  ссылку можно скопировать, «назад» работает.
- **Серверное состояние** — только React Query; локальное — `useState` компонентов.
- **Формы** — `react-hook-form` + zod-резолвер (регистрация, создание и правка товара,
  настройки мастерской, checkout).
- **Дизайн-система** — Tailwind 4 через `@theme` в `src/styles.css`: тёплая бумага `paper`,
  почти чёрный `ink`, hairline `line`, кислотный `accent`; шрифты `Unbounded` (display) и
  `Inter` (текст) подключены в `index.html`.
- **Деньги на фронте** — только форматирование (`lib/money.ts`), арифметика — на сервере.
- **В dev** запросы идут на `/api` через прокси Vite (`5173 → 3000`), поэтому cookie остаётся
  same-origin и CORS не мешает. В проде фронт и API обязаны жить на одном сайте.

### 10.4. Тесты фронтенда

`vitest` + `jsdom`, 13 файлов: `api/{catalog,client,media,search}.test.ts`,
`features/cart/CartPage.test.tsx`, `features/catalog/{CatalogPage,ProductGrid,categories}.test`,
`features/orders/CheckoutPage.test.tsx`, `features/seller/ProductEditForm.test.tsx`,
`features/recommendations/RecommendationsBlock.test.tsx`, `lib/{money,date}.test.ts`.
Запросы подменяются через `vi.mock` модулей `src/api` — MSW не используется.

---

## 11. Эксплуатация и качество

### 11.1. Окружение (`.env.example`)

| Группа | Переменные (основные) | Зачем |
|---|---|---|
| Ядро | `NODE_ENV`, `PORT`, `API_PREFIX`, `APP_PUBLIC_URL`, `WEB_PUBLIC_URL`, `DATABASE_URL` | базовый запуск |
| Auth | `JWT_ACCESS_SECRET` (≥32), `JWT_ACCESS_TTL`, `COOKIE_DOMAIN`, `COOKIE_SECURE`, `CORS_ORIGINS` | вход по cookie |
| Платежи | `PAYMENT_PROVIDER=fake`, `PAYMENT_FAKE_MODE=auto`/`manual`, `PAYMENT_FAKE_UI=dev`/`sbp`, `PAYMENT_EXPIRY_WORKER_ENABLED`, `PAYMENT_TTL_MINUTES`, `COMMISSION_RATE_BPS` | заглушка и комиссия |
| Эмбеддинги | `AI_BASE_URL`, `AI_API_KEY`, `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS=1024`, `EMBEDDING_WORKER_ENABLED` | векторный поиск |
| S3/медиа | `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`, `MEDIA_PUBLIC_BASE_URL`, `MEDIA_MAX_BYTES`, `MEDIA_UPLOAD_TTL_SECONDS`, `MEDIA_CLEANUP_*` | presigned upload |
| Maintenance | `MAINTENANCE_INTERVAL_MINUTES`, `SEARCH_MAINTENANCE_WORKER_ENABLED`, `ORDER_MAINTENANCE_WORKER_ENABLED`, `USER_INTERACTION_RETENTION_DAYS`, `EMBEDDING_JOB_RETENTION_DAYS`, `CHECKOUT_RETENTION_DAYS` | уборка данных |
| Демо | `DEMO_PASSWORD` | пароль демо-аккаунтов для `seed:demo` |

`.env` каждого приложения в `.gitignore`; в репозиторий попадает только `.env.example`.

### 11.2. Локальный запуск и инфраструктура

```powershell
docker compose up -d          # postgres:5433 (pgvector:pg18) + minio:9000/9001
npm run migrate:deploy        # или migrate:dev
npm run seed:categories       # дерево категорий
npm run seed:demo             # демо-мастерские, товары, медиа
npm run media:init            # бакет и публичная политика (MinIO/S3)
npm run dev                   # api :3000 + web :5173
```

`WORKERS`: `EMBEDDING_WORKER_ENABLED`, `PAYMENT_EXPIRY_WORKER_ENABLED`, `MEDIA_CLEANUP_WORKER_ENABLED`,
`SEARCH_MAINTENANCE_WORKER_ENABLED`, `ORDER_MAINTENANCE_WORKER_ENABLED` — на «лишних»
инстансах их выключают, чтобы не дублировать циклы.

### 11.3. CI (`.github/workflows/ci.yml`)

Один job `api` на `ubuntu-latest` с сервис-контейнером `pgvector/pgvector:pg18` (порт 5433)
и `TEST_DATABASE_URL` на отдельную базу `art_shop_test`; шаги:

1. `npm ci` (Node 24, кэш npm);
2. `npm run prisma:validate`;
3. `npm run lint` (eslint для api и web);
4. `npm run typecheck` (`tsc --noEmit` + тестовый tsconfig + web);
5. `npm run api:test` (unit + e2e/integration);
6. `npm run web:check` (lint + typecheck + vitest);
7. `npm run web:build`.

В CI воркеры выключены (`PAYMENT_EXPIRY_WORKER_ENABLED=false`,
`EMBEDDING_WORKER_ENABLED=false`) — тесты не должны зависеть от таймеров.

### 11.4. Уровни тестов

| Уровень | Где | Что проверяет | Внешние системы |
|---|---|---|---|
| Unit | `apps/api/src/**/*.spec.ts` (38) | доменные функции, сервисы с фейковыми портами, гарды, DTO, изоляцию схем | нет |
| Integration | `apps/api/test/integration` (4) | SQL, транзакции, резервы, векторы, поиск, конкурентность | Postgres |
| e2e | `apps/api/test/e2e` (8) | HTTP-сценарии через `supertest` + реальная БД | Postgres, фейки S3/AI |
| Web | `apps/web/src/**/*.test.{ts,tsx}` (13) | компоненты, разбор денег, конверт ошибок, query string | `vi.mock` |

Фейки из `apps/api/test/support`: `fake-embedding-provider.ts`, `in-memory-object-storage.ts`,
`auth.ts` (хелперы логина). `test/global-setup.ts` накатывает миграции на тестовую БД;
`vitest.e2e.config.ts` запускает файлы последовательно (`fileParallelism: false`).

### 11.5. Правила и проверки перед коммитом

`CONTRIBUTING.md` фиксирует: ESM-импорты с `.js`; деньги — копейки (`*Minor`); репозитории —
`abstract class` в `domain`, Prisma — только в `infrastructure`; Prisma Client — только из
`src/generated/prisma`; публичный API модуля — только через `index.ts`; `process.env` — только
в конфиге; миграции — `--create-only` и без правки применённых.

Перед коммитом:

```powershell
npm run lint; npm run typecheck; npm run api:check; npm run web:check
npm run api:build; npm run web:build; npm run prisma:validate
```

`npm run check` требует поднятого Postgres на `5433` (e2e используют `art_shop_test`).

Формат коммитов: `type(scope): summary`, типы `feat|fix|docs|refactor|test|chore`
(например, `refactor(search): isolate search module schema from catalog, cart, orders`).

---

## 12. Ограничения и техдолг

Ниже — **что реально следует из кода** на описанный коммит (без оценок «плохо/хорошо»;
развёрнутый разбор и приоритеты — в `docs/reports/01-project-audit.md` и `docs/ROADMAP.md`).

| # | Ограничение | Где видно |
|---|---|---|
| 1 | Оплата — только заглушка `fake`, деньги не двигаются; возврат — no-op `refund` | `payments/infrastructure/fake-payment.provider.ts`; конфиг запрещает `fake` в проде |
| 2 | Нет вебхуков: статус оплаты подтверждается запросом (`POST /orders/:id/pay`) или сразу в `auto`-режиме | `OrderService.pay`, `CheckoutService.checkout` |
| 3 | Межмодульные ссылки без FK — целостность держат код и тесты, а не БД | схемы `catalog`, `cart`, `orders`, `payments`, `search`, `media` |
| 4 | Часть операций идёт в **общей транзакции** `orders → catalog` (резерв, коммит, возврат) — модули связаны по `tx` | `CheckoutService.createCheckoutInTransaction`, `catalog.reserve/commit` |
| 5 | Очередь эмбеддингов без брокера: задачи — строки `EmbeddingJob`, воркеры — в процессе API | `search/application/embedding.worker.ts` |
| 6 | Векторный поиск — точный перебор: ANN-индекса (`hnsw`/`ivfflat`) в миграциях нет | `prisma/migrations/*` |
| 7 | Проекции (`search`, `media.usage`, картинки товара) обновляются **best effort**; расхождение лечится скриптами | `refreshSearch`, `syncProductMedia`, `search-rebuild.mjs` |
| 8 | Список `shopIds` передаётся в SQL массивом — при росте числа мастерских это станет узким местом | `prisma-product.repository.ts`, `prisma-search.repository.ts` |
| 9 | Типы ответов на фронте продублированы вручную (OpenAPI и кодогенерации нет) | `apps/web/src/api/types.ts` |
| 10 | Refresh-токена и CSRF-защиты нет; зарезервированы только `JWT_REFRESH_*` | `shared/kernel/config/index.ts`, `docs/SECURITY.md` |
| 11 | RLS в PostgreSQL не используется: доступ ограничивает приложение | миграции, `docs/SECURITY.md` |
| 12 | Публичного API для `PlatformSetting` нет — настройки меняются SQL-ом или миграцией | `platform.module.ts` |
| 13 | Часть идентификаторов создаётся `randomUUID()` (v4), хотя в БД по умолчанию `uuid(7)` | `checkout.service.ts`, `media.service.ts` |
| 14 | Админ-интерфейса нет: роль `ADMIN` и модерация есть только в модели данных | `identity`, `apps/web` |
| 15 | Воркеры не масштабируются горизонтально без ручного выключения флагов на «лишних» инстансах | `*_WORKER_ENABLED` |

---

## 13. Приложение: глоссарий и карта файлов

### 13.1. Глоссарий

| Термин | Значение в этом проекте |
|---|---|
| Модуль | Вертикаль `modules/<name>` со своим `index.ts`, схемой БД и Nest-модулем |
| Владелец данных | Модуль, которому принадлежит схема; только он её читает и пишет |
| Снимок (snapshot) | Данные, которые владелец передаёт другому модулю, чтобы тот не читал схему |
| Проекция | Копия данных для быстрого чтения (`ProductSearchDoc`, `MediaUsage`, `image*Urls`) |
| Деградация | Работа без AI/S3: FTS вместо векторов, «популярное» вместо персонального, `503` на медиа |
| Резерв | Забронированный остаток на время оплаты (`StockReservation(ACTIVE)`) |
| `*Minor` | Деньги в целых копейках (`priceMinor`, `totalMinor`, `platformFeeMinor`) |
| Дедупликация задачи | `EmbeddingJob.dedupeKey = "text:{productId}"` — одна задача на товар |
| Best effort | Побочный эффект (проекция, сигнал), ошибка которого не ломает основную операцию |

### 13.2. Карта «файл → ответственность» (для онбординга)

| Файл | Ответственность |
|---|---|
| `apps/api/src/main.ts` | bootstrap и запуск HTTP |
| `apps/api/src/app.module.ts` | композиция модулей |
| `apps/api/src/shared/kernel/config/index.ts` | вся конфигурация и валидация env |
| `apps/api/src/shared/kernel/web/setup-app.ts` | префикс, cookie, CORS, фильтры, shutdown |
| `apps/api/src/shared/kernel/errors/domain-error.ts` | коды и HTTP-статусы доменных ошибок |
| `apps/api/src/shared/kernel/money.ts` | копейки и деление суммы заказа |
| `apps/api/src/shared/kernel/persistence/unit-of-work.ts` | абстракция транзакции |
| `apps/api/src/shared/database/prisma-unit-of-work.ts` | транзакция Prisma |
| `apps/api/src/shared/kernel/web/auth/*` | гарды, `principal`, роли |
| `apps/api/src/modules/catalog/application/catalog.service.ts` | витрина, резервы, `refreshSearch` |
| `apps/api/src/modules/catalog/application/seller-catalog.service.ts` | кабинет мастера, жизненный цикл товара |
| `apps/api/src/modules/search/application/search-projection.ts` | вход проекции для каталога |
| `apps/api/src/modules/search/application/search.service.ts` | векторный поиск, FTS-деградация, «похожие» |
| `apps/api/src/modules/search/application/embedding.worker.ts` | пересчёт векторов |
| `apps/api/src/modules/search/application/recommendation.service.ts` | сигналы и персональная выдача |
| `apps/api/src/modules/cart/application/cart.service.ts` | корзина и её доступность |
| `apps/api/src/modules/orders/application/checkout.service.ts` | checkout: идемпотентность, резервы, оплата |
| `apps/api/src/modules/orders/application/order.service.ts` | статусы заказа, оплата, отмена, отправка |
| `apps/api/src/modules/platform/application/idempotency.service.ts` | ключи идемпотентности |
| `apps/api/src/modules/media/application/media.service.ts` | presigned upload, sharp, публичные URL |
| `apps/web/src/api/client.ts` | fetch с cookie и разбор конверта ошибок |
| `apps/web/src/app/session.ts` | сессия и мутации входа |
| `apps/web/src/app/App.tsx` | маршруты SPA |
| `apps/api/.dependency-cruiser.cjs` | машинная проверка границ модулей и слоёв |

### 13.3. Как поддерживать отчёт в актуальном состоянии

1. Изменилась схема — сверьте разделы 7.1–7.5 со `prisma/schema/*` и числом миграций.
2. Появился модуль или маршрут — обновите таблицы 5.1, 6.2 и 8.1–8.4.
3. Добавлен воркер или фоновый цикл — таблица 6.7.
4. Изменились правила слоёв — раздел 4 и `.dependency-cruiser.cjs`.
5. Пересчитайте объёмы кода (раздел 1):

```powershell
$api = Get-ChildItem -Recurse -File 'apps\api\src' -Include *.ts |
  Where-Object { $_.FullName -notmatch '\\generated\\' }
"api: файлов $($api.Count), строк $(($api | Get-Content | Measure-Object -Line).Lines)"
$web = Get-ChildItem -Recurse -File 'apps\web\src' -Include *.ts,*.tsx
"web: файлов $($web.Count), строк $(($web | Get-Content | Measure-Object -Line).Lines)"
```

---

_Отчёт подготовлен по состоянию кода на коммит `930128c` (ветка `main`)._


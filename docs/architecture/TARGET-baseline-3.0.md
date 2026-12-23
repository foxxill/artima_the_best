# Архитектура бэкенда маркетплейса handmade-товаров — baseline 3.0 (ESM)

> **Статус: целевая архитектура (design reference).** Документ описывает продукт целиком и
> **не отражает текущую реализацию**.
> Текущее состояние — `docs/ARCHITECTURE.md`; фактический срез MVP — `docs/architecture/MVP.md`;
> что дальше — `docs/ROADMAP.md`.

**Версия:** 3.0 · **Статус:** baseline для этапа 0 · **Область:** backend (NestJS 12, ESM)
**Заменяет:** `ARCHITECTURE.md` v2.1. Файл v2.1 остаётся историей и не обновляется.

Модульный монолит на ESM, подготовленный к поэтапному выделению любого модуля в отдельный сервис
со своей БД. Границы доменов проверяются в CI, а не держатся на дисциплине.

## 0. Что изменилось относительно 2.1

| # | Было (2.1) | Стало (3.0) | Почему |
|---|---|---|---|
| 1 | CommonJS, NestJS 11 | **ESM**, NestJS 12.6 | Nest 12 публикуется как ESM (`@nestjs/core@12.6.0` → `"type": "module"`). На CJS версия заморожена на 11 |
| 2 | `moduleFormat = "cjs"` | `moduleFormat = "esm"` + `prisma.config.ts` | Prisma 7 не грузит `.env` сам и убрал `package.json#prisma`; конфиг — TS-файл |
| 3 | «Outbox не вводим» | **Outbox** `platform.OutboxEvent` + диспетчер | Падение между `COMMIT` и публикацией теряло событие; `EventEmitter2` не работает между процессами |
| 4 | Подписчики на события без указания транспорта | **Матрица доставки** (§9.1) | Иначе этап «воркеры отдельным процессом» молча ломает `search` и `shops` |
| 5 | `commissionRateSnapshot Decimal(4,2)` | `commissionRateBps Int` (1000 = 10%) | `Decimal` из Prisma — decimal.js → `Number()` → float там, где обещали целые копейки |
| 6 | CHECK `SHIPPED ⇒ trackingNumber` | `Order.isPickupSnapshot` + CHECK с исключением | Заказ с самовывозом не мог стать `SHIPPED` никогда |
| 7 | `Checkout.idempotencyKey` + `IdempotencyRecord` | Один источник — `IdempotencyRecord` | Два механизма дают два разных ответа на повтор |
| 8 | `CREATE EXTENSION vector` отдельным шагом | **Первым стейтментом первой миграции** | Иначе миграция с `vector(1536)` падает, включая shadow DB |
| 9 | `db push` не запрещён | Явный запрет + проверка в CI | `db push` сносит CHECK и частичные индексы |
| 10 | AITunnel вызывается напрямую | Порты `EmbeddingProvider` / `VisionProvider`, env `AI_*` | Смена шлюза не должна трогать воркеры |
| 11 | Jest + ts-jest | **Vitest + unplugin-swc** | Jest в ESM требует `--experimental-vm-modules` и ломается на `ts-jest` |
| 12 | Нет обвязки | helmet, throttler+Redis, prom-client, terminus, nestjs-cls, `@nestjs/bullmq` | Без них требования §18 нечем реализовать |
| 13 | Node 22 / PG 17 / BullMQ 5 | Node 24 LTS / PG 18 / BullMQ 6.7 | Node 22 и PG 17 в maintenance; Prisma требует Node ≥ 22.18 или ≥ 24.11 |

Полный список правок — в §24.4.

## 1. Продукт и границы

Мастер ведёт мастерскую, публикует изделия (в наличии и под заказ), покупатель собирает корзину,
оплачивает, получает товар и оставляет отзыв. Деньги покупателя до подтверждения получения
находятся на стороне провайдера (Безопасная сделка), платформа удерживает комиссию с товаров,
мастер получает выплату после подтверждения.

**В scope:** регистрация и профиль, мастерская, каталог с вариантами и остатками, загрузка фото,
корзина, checkout с разбиением по мастерским, оплата и выплаты, статусы доставки, самовывоз,
отзывы, векторный поиск и «похожие изделия», уведомления, минимальная админка.

**Не в scope:** чат покупателя с мастером (контакты раскрываются после оплаты), персонализация
изделий, OAuth/SMS-вход, мультивалютность, доставка за пределы РФ, API перевозчиков, мобильные
приложения, версионирование API.

## 2. Как читать документ

| Раздел | Содержание |
|---|---|
| §3 | Зафиксированные продуктовые и технические решения |
| §4 | Runtime, версии, `package.json`, `tsconfig`, `nest-cli.json` |
| §5 | Правила импортов, декораторы, интероп с CJS, bootstrap |
| §6 | Prisma 7 в ESM, `prisma.config.ts`, порядок миграций |
| §7 | Тесты, сборка, Docker |
| §8 | Структура репозитория, границы модулей, проверки в CI |
| §9 | События и Outbox, деньги, идемпотентность |
| §10 | Аутентификация, ошибки, конфигурация, логи |
| §11 | Модули и границы ответственности |
| §12 | Домен заказов |
| §13 | Домен платежей |
| §14 | Домен каталога |
| §15 | Домен поиска |
| §16 | Схема моделей Prisma |
| §17 | Ручные SQL-миграции |
| §18 | Очереди, надёжность, безопасность |
| §19 | Деплой и эксплуатация |
| §20 | Тестирование |
| §21 | Порядок разработки |
| §22 | Спайки и риски |
| §23 | Открытые вопросы |
| §24 | Приложения: env, ADR, глоссарий, changelog |

## 3. Зафиксированные решения

### 3.1. Продуктовые

| № | Решение | Следствие в коде |
|---|---|---|
| 1 | Одна мастерская на пользователя, без сотрудников | `Shop.ownerUserId @unique`, RBAC не нужен |
| 2 | Постмодерация, без премодерации | публикация сразу, скрытие админом (`isHidden`) |
| 3 | Только физические товары | нет услуг, нет электронной доставки |
| 4 | Срок изготовления ≤ 60 дней | `leadTimeDays` на товаре и варианте, CHECK |
| 5 | `MADE_TO_ORDER` ⇒ `stockQty = null` | резерв не ведётся; переключение типа только при `reservedQty = 0` |
| 6 | Персонализация не нужна | пожелание — свободный текст в `shippingNotes` |
| 7 | Только RUB | `currency` один раз в заказе, не в строках |
| 8 | Платформа не принимает деньги на свой счёт | модель «платформа», номинальный счёт |
| 9 | Безопасная сделка: 1 заказ = 1 сделка | `PaymentDeal`, `Payout`; в MVP — заглушка (№28) |
| 10 | Комиссия 10% только с товаров, не с доставки | `commissionRateBps` в `PlatformSetting`, снимок в заказе |
| 11 | Выплата: кнопка «Товар получен» либо 14 дней | очередь `auto-complete` |
| 12 | Возврат: полный до отправки, после — вручную админом | `payoutHold`, ручной возврат |
| 13 | Только фиксированные тарифы мастера (DBS) | нет интеграций с перевозчиками |
| 14 | Только Россия | нет таможни и валют |
| 15 | Один платёж на один заказ | корзина из 2 мастерских = 2 платежа |
| 16 | Одна эмбеддинг-модель для всех векторов | `vector(1536)`, одно пространство |
| 17 | Фото описывает vision-модель, эмбеддится текст | `ProductImageCaption` |
| 18 | 10–50k товаров, HNSW после 5–10k | до порога — точный перебор |
| 19 | Эмбеддинги только фоново | продавец не ждёт ответа |
| 20 | Email + пароль, JWT в httpOnly cookie | без OAuth/SMS |
| 21 | Redis + BullMQ с этапа 0; **Outbox есть** | идемпотентность: `OutboxEvent` + `ProcessedEvent` |
| 22 | Глобальный префикс `/api`, без версий, только русский | `app.setGlobalPrefix('api')` |
| 23 | Чата нет, контакты раскрываются после оплаты | `sellerContacts` заполняется на `PAID` |
| 24 | Хостинг в РФ, 152-ФЗ с первого дня | БД, S3, Redis, логи — в РФ |
| 25 | Варианты обязательны, минимум один (default) | цена и остаток живут на `ProductVariant` |
| 26 | Рейтинг: истина в `reviews.RatingAggregate` | `Shop.ratingAvg` — асинхронная проекция |
| 27 | Комиссия удерживается в момент оплаты | мастер получает ровно `sellerPayoutMinor` |
| 28 | Оплата в MVP — заглушка | `PAYMENT_PROVIDER=fake`, деньги никуда не идут |
| 29 | Заглушка проходит тот же путь | сделка → платёж → `payment.succeeded` → `PAID` → выплата |
| 30 | Заглушка физически невозможна в проде | отказ старта при `production` + `fake` |
| 31 | **Самовывоз поддержан** | `DeliveryMethod.isPickup` → `Order.isPickupSnapshot`, CHECK без трека |
| 32 | **Cookie-auth требует одного сайта** | фронт и API same-site в проде (`example.ru` + `api.example.ru`) |

### 3.2. Технические

| № | Решение | Обоснование |
|---|---|---|
| T1 | Между доменами — только строковые id, без `@relation` | модуль выносится в отдельную БД без правки схемы |
| T2 | Внутри домена `@relation` разрешены | целостность внутри домена |
| T3 | Репозиторий = abstract class в `domain/` + `prisma-*.repository.ts` | подмена на in-memory в тестах |
| T4 | Межмодульно — только публичный `index.ts` | запрет на импорт внутренностей |
| T5 | События — `EventEmitter2` в процессе; BullMQ — отложенное и повторяемое | матрица доставки §9.1 |
| T6 | Контракты событий — в `shared/contracts` | разрыв циклов зависимостей |
| T7 | Деньги — `Int` в копейках, суффикс `Minor` | нет ошибок округления |
| T8 | Идемпотентность — `Idempotency-Key` → `IdempotencyRecord` | единственный механизм |
| T9 | Пароли — `@node-rs/argon2` (argon2id) | prebuilt-бинарники, без node-gyp на Windows/CI |
| T10 | Access 15 мин + refresh 30 дней, ротация, **хеш токена в БД** | отзыв украденной сессии |
| T11 | CSRF — double-submit cookie | cookie-based auth требует защиты |
| T12 | `DomainError(code, message, meta)` + `Result<T, E>` | контроллер не знает доменной логики |
| T13 | Все внешние интеграции — порт в `domain/`, адаптер в `infrastructure/` | песочницы, подмена, тесты |
| T14 | **ESM-only, без CJS-островов** | Nest 12 — ESM; см. §4 |
| T15 | **Один источник валидации — zod** (Standard Schema) | нет дубля `class-validator` + zod |
| T16 | **Outbox пишется в транзакции изменения данных** | событие не теряется |
| T17 | **Ставки — целые bps, не Decimal** | decimal.js не проникает в домен |
| T18 | **AI за портами** `EmbeddingProvider` / `VisionProvider` | смена шлюза = конфиг |
| T19 | **In-process подписчики живут только в процессе API** | иначе этап 19 ломает доставку событий |

## 4. Runtime и ESM

### 4.1. Версии

Версии фиксируются в `package.json` и `package-lock.json`. `latest` не используется ни для чего,
кроме осознанного обновления: у Prisma `latest` сейчас указывает на `8.0.0-rc.35`.

| Слой | Версия | Примечание |
|---|---|---|
| Node.js | **24.11+** (`>=24.11.0 <25`) | 22 в maintenance с 2025-10; Prisma требует `^22.18 \|\| ^24.11 \|\| >=26` |
| TypeScript | **6.0.x** | Nest CLI 12 собран на TS ~6.0; декораторы проверить в спайке S8 |
| NestJS | **12.6.x** | `@nestjs/core` и `@nestjs/common` публикуются как ESM |
| @nestjs/cli | **12.0.x** | builder `tsc`; webpack не используем |
| Prisma CLI / Client | **7.10.x**, точный пин | `8.x` — RC, не тянуть |
| PostgreSQL | **18** (17 допустим) | EOL: 18 — 2030, 17 — 2029 |
| pgvector | **0.8.x** | образ `pgvector/pgvector:pg18` |
| Redis | **7.4** | standalone или Sentinel; Cluster BullMQ не поддерживает |
| BullMQ | **6.7.x** | + `@nestjs/bullmq`, `ioredis@6` |
| Валидация | **zod 4.x** | Nest 12 понимает Standard Schema (спайк S9) |
| Логи | pino 9 + nestjs-pino | JSON, маскирование |
| Тесты | vitest 5 + unplugin-swc + supertest + testcontainers | |
| Границы | eslint 9 (flat) + typescript-eslint 8 + dependency-cruiser 16 | |
| Файлы | sharp, S3-совместимое хранилище | MinIO в dev, объектное хранилище РФ в проде |
| Пароли | @node-rs/argon2 | |

### 4.2. package.json

```json
{
  "name": "art-shop-backend",
  "private": true,
  "type": "module",
  "engines": { "node": ">=24.11.0 <25" },
  "scripts": {
    "dev": "nest start --watch",
    "dev:fallback": "node --watch --enable-source-maps dist/main.js",
    "build:watch": "tsc -p tsconfig.build.json -w --preserveWatchOutput",
    "build": "prisma generate && tsc -p tsconfig.build.json",
    "start": "node --enable-source-maps dist/main.js",
    "start:worker": "node --enable-source-maps dist/worker.js",
    "migrate:dev": "prisma migrate dev",
    "migrate:deploy": "prisma migrate deploy",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:int": "vitest run --config vitest.int.config.ts",
    "lint": "eslint .",
    "depcruise": "depcruise src --config .dependency-cruiser.cjs",
    "schema:isolation": "node scripts/check-schema-isolation.ts",
    "check": "npm run lint && npm run depcruise && tsc --noEmit && npm run test"
  }
}
```

`"type": "module"` обязателен: без него tsc выдаст ESM-синтаксис в `.js`, и Node будет трактовать
файлы как CJS. `node scripts/*.ts` работает без флагов — type stripping включён в Node 24 по умолчанию
(при условии, что в скрипте нет enum/decorators/namespace).

### 4.3. tsconfig.json

```json
{
  "compilerOptions": {
    "target": "ES2023",
    "lib": ["ES2023"],
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "verbatimModuleSyntax": true,
    "isolatedModules": true,
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "useDefineForClassFields": false,
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "exactOptionalPropertyTypes": false,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "sourceMap": true,
    "incremental": true,
    "rootDir": "src",
    "outDir": "dist",
    "types": ["node"]
  },
  "include": ["src/**/*.ts"],
  "exclude": ["node_modules", "dist", "test"]
}
```

Почему именно так:

- `module`/`moduleResolution`: `NodeNext` — единственный режим, который корректно описывает Node ESM
  (условные экспорты, `.js`-расширения, `imports`).
- `verbatimModuleSyntax`: запрещает «магическое» стирание импортов; требует `import type` там, где
  нужен только тип. Это ловит ошибки на этапе компиляции, а не в рантайме.
- `emitDecoratorMetadata` + `useDefineForClassFields: false`: при `true` (дефолт для ES2022+)
  поля классов определяются через `Object.defineProperty`, что ломает DI Nest и `class-transformer`.
- `noUncheckedIndexedAccess`: `arr[0]` получает тип `T | undefined` — меньше неожиданностей в домене.

`tsconfig.build.json`:

```json
{
  "extends": "./tsconfig.json",
  "exclude": ["node_modules", "dist", "test", "**/*.spec.ts", "**/*.int-spec.ts"]
}
```

### 4.4. nest-cli.json

```json
{
  "$schema": "https://json.schemastore.org/nest-cli",
  "collection": "@nestjs/schematics",
  "sourceRoot": "src",
  "compilerOptions": {
    "builder": "tsc",
    "deleteOutDir": true,
    "assets": [{ "include": "shared/mail/templates/**/*", "outDir": "dist" }]
  }
}
```

`builder: "tsc"` — принципиально. Webpack в ESM-проекте с Nest создаёт проблемы с динамическими
импортами и `import.meta`; tsc отдаёт ровно ту структуру файлов, что описана в `src/`. Ассеты
(шаблоны писем) копируются отдельно, потому что tsc их не переносит.

## 5. Правила импортов, декораторы, интероп с CJS

### 5.1. Шесть правил ESM, которые проверяются линтом

1. **Относительный импорт — всегда с расширением `.js`**, даже если файл `.ts`:
   `import { Money } from '../../shared/kernel/money.js'`. ESM не достраивает расширения.
2. **Каталог не импортируется**: `import { CatalogModule } from '../catalog/index.js'`.
   Это же правило и делает публичный API модуля явным: нельзя «случайно» импортировать папку.
3. **Типы — только через `import type`** (`verbatimModuleSyntax`): `import type { OrderStatus } from './enums.js'`.
4. **Никаких path-алиасов** (`@/shared/...`). Обоснование ниже.
5. **JSON — с import attribute**: `import pkg from './package.json' with { type: 'json' }`.
6. **`__dirname` и `__filename` не существуют**. Вместо них `import.meta.dirname` (Node 20.11+)
   и `new URL('./templates/', import.meta.url)`.

### 5.2. Почему без алиасов

`tsc` не переписывает пути при эмите. Варианты обойти это — `tsc-alias` (ещё один шаг сборки и
расхождение dev/prod), или `imports` в `package.json` (одна статическая карта не может указывать
одновременно в `src/` для watch-режима и в `dist/` для прода), или бандлер (webpack — см. §4.4).
Каждый вариант добавляет слой, который ломается тихо. Относительные пути длиннее, но их понимает
ровно каждый инструмент: tsc, Node, vitest, dependency-cruiser, IDE.

Внутри модуля глубина 3–4, между модулями — ровно один `index.js`. Читаемость не страдает.

### 5.3. Ловушка декораторов: не `tsx`, не `ts-node`, не esbuild

`esbuild` (а значит `tsx`, `ts-node/esm` в быстром режиме, vitest по умолчанию) **не умеет
`emitDecoratorMetadata`**. Симптом: Nest стартует, но конструктор получает `undefined` вместо
зависимости и падает с `Cannot read properties of undefined`. Это самая частая причина «ESM не
работает с Nest».

Правила:

- разработка — `nest start --watch` (внутри tsc), при проблемах — связка `tsc -w` + `node --watch`;
- в тестах — `unplugin-swc` с `decoratorMetadata: true` (§7.1);
- `tsx` допустим только для одноразовых скриптов без DI (сиды, backfill).

`reflect-metadata` импортируется **первой строкой** entrypoint и в тестовом setup, до любого Nest-кода.

### 5.4. Интероп с CJS-пакетами

Node умеет импортировать CJS из ESM, но форма импорта зависит от того, что пакет экспортирует.

| Пакет | Как импортировать | Почему |
|---|---|---|
| `ioredis` | `import Redis from 'ioredis'` | default export; named `{ Redis }` в ESM не резолвится |
| `argon2` (если не `@node-rs`) | `import argon2 from 'argon2'` | CJS с default |
| `supertest` | `import request from 'supertest'` | CJS с default |
| `eventemitter2` | `import { EventEmitter2 } from 'eventemitter2'` | `module.exports.X` распознаётся лексером |
| `bullmq` | `import { Queue, Worker } from 'bullmq'` | named-экспорты в CJS-сборке |
| `class-validator` (если оставить) | `import { IsString } from 'class-validator'` | работает, но мы уходим на zod |
| `file-type` | **только ESM**: `import { fileTypeFromFile } from 'file-type'` | v19+ чистый ESM; ранее требовал dynamic import |
| `pino` | `import pino from 'pino'` | default |
| `sharp` | `import sharp from 'sharp'` | двойной экспорт, default безопаснее |

Правило: **если пакет CJS и named-импорт падает, не ставьте `createRequire` — используйте default
import**. `createRequire` в коде приложения запрещён линтом (кроме `scripts/`).

### 5.5. Bootstrap

```ts
// src/main.ts
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { loadConfig } from './shared/kernel/config/index.js';
import { setupApp } from './shared/kernel/web/setup-app.js';

const config = loadConfig();
const app = await NestFactory.create(AppModule, { bufferLogs: true });

setupApp(app, config);            // префикс, helmet, CORS, cookies, CSRF, фильтры, пайпы
await app.listen(config.PORT, '0.0.0.0');
```

Top-level await разрешён **только в entrypoint** (`main.ts`, `worker.ts`, `scripts/*`). В библиотечных
модулях его быть не должно: иначе пакет нельзя загрузить синхронно (`require(esm)`), что ломает
часть инструментов и CLI.

`setupApp` в kernel отвечает за: `setGlobalPrefix(config.API_PREFIX)`, `trust proxy`,
`helmet`, `cookie-parser`, CORS с `credentials: true` и явным origin, глобальный
`ValidationPipe`/zod-пайп, `DomainErrorFilter`, `RequestIdInterceptor`, `LoggingInterceptor`.

## 6. Prisma 7 в ESM

### 6.1. Генератор

`prisma/schema/base.prisma`:

```prisma
generator client {
  provider               = "prisma-client"
  output                 = "../src/generated/prisma"
  runtime                = "nodejs"
  moduleFormat           = "esm"
  generatedFileExtension = "ts"
  importFileExtension    = "js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
  schemas  = ["identity", "users", "media", "shops", "catalog", "shipping",
              "cart", "orders", "payments", "reviews", "search", "platform"]
}
```

Ключевые отличия генератора `prisma-client` от старого `prisma-client-js`:

- `output` **обязателен**, «магии» в `node_modules` больше нет;
- генерируется **plain TypeScript**, который собирается вашим `tsc` вместе с остальным кодом;
- `moduleFormat = "esm"` + `importFileExtension = "js"` дают внутренние импорты с `.js`, иначе
  сгенерированный код не слинкуется;
- `.env` в рантайме не загружается (это делает приложение через `@nestjs/config`);
- **нет `index.ts`**: импорт идёт из конкретных файлов (`client.js`, `enums.js`, `models.js`).

Если в закреплённой версии Prisma какой-то опции нет, `prisma generate` скажет об этом сразу —
проверяется спайком S6 до написания моделей.

### 6.2. prisma.config.ts

Prisma 7 читает конфиг из TS-файла и **не загружает `.env` автоматически**.

```ts
// prisma.config.ts
import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema',                                  // каталог со *.prisma
  migrations: {
    path: 'prisma/migrations',
    initShadowDb: 'CREATE EXTENSION IF NOT EXISTS vector SCHEMA public;',
  },
  datasource: {
    url: env('DATABASE_URL'),
    shadowDatabaseUrl: process.env.DATABASE_SHADOW_URL,
  },
});
```

`initShadowDb` — то место, где расширение `vector` появляется в shadow-базе до проигрывания
миграций (см. §6.4). Если переменная не задана, Prisma создаёт shadow-базу сама, но расширение
в ней всё равно нужно.

`datasource.url` обязателен: без него CLI не знает, куда подключаться, даже если URL есть в схеме.

### 6.3. Импорт клиента в приложении

```ts
// src/shared/database/prisma.service.ts
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '../../generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit(): Promise<void> {
    await this.$connect();
    this.logger.log('prisma connected');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
```

Правила:

- перечисления — `import { OrderStatus } from '../../generated/prisma/enums.js'`;
- типы моделей — `import type { Order } from '../../generated/prisma/models.js'`;
- `src/generated/prisma` в `.gitignore`, но **не** в `.eslintignore`-исключениях проекта:
  в `eslint.config.js` каталог исключается явно, иначе линт будет ругаться на сгенерированный код;
- `prisma generate` обязателен перед `tsc`: без него типов нет. В Docker — в build-стадии (§7.3),
  локально — `npm run build` уже включает генерацию.

### 6.4. Порядок миграций: расширение — первым

Порядок жёсткий, иначе этап 0 не закроется:

```bash
npx prisma migrate dev --create-only --name init
```

Первым стейтментом созданной миграции:

```sql
CREATE EXTENSION IF NOT EXISTS vector SCHEMA public;
CREATE SCHEMA IF NOT EXISTS identity;
-- ... остальные 11 схем
```

Почему нельзя вынести это «в отдельный шаг после миграций»:

1. Prisma генерирует `CREATE TABLE "search"."ProductEmbedding" (... "embedding" vector(1536) ...)`
   уже в первой миграции, где описана модель.
2. `migrate dev` проигрывает всю историю миграций в **shadow-базе**; если расширения там нет,
   падает сравнение схем, а не только применение.
3. `SCHEMA public` указывается явно: модели живут в `search`, а тип должен резолвиться из `search_path`.

На управляемом PostgreSQL в РФ `CREATE EXTENSION` требует прав владельца БД — это отдельный пункт
чек-листа переноса (§19.4).

### 6.5. Что запрещено

| Запрет | Причина | Проверка |
|---|---|---|
| `prisma db push` | не создаёт миграций, сносит CHECK и частичные индексы | поиск строки в CI |
| `prisma migrate reset` на любой БД, кроме локальной | уничтожает данные | `NODE_ENV` + имя БД в скрипте |
| правка `prisma/migrations/*` после применения | ломает контрольные суммы | ревью + CI-проверка `migrate diff` |
| импорт `@prisma/client` | клиент генерируется в `src/generated` | ESLint `no-restricted-imports` |
| `Decimal` в домене денег | decimal.js вместо копеек | ревью + типы (`Money`) |

`Decimal` допускается ровно в одном месте — `RatingAggregate.ratingAvg` (это не деньги), и на
границе домена конвертируется в `number` явным `toNumber()`.

## 7. Тесты, сборка, Docker

### 7.1. Vitest вместо Jest

Jest в ESM требует `NODE_OPTIONS=--experimental-vm-modules`, ESM-пресета `ts-jest`,
`moduleNameMapper` для `.js`-расширений и всё равно спотыкается на транзитивных ESM-пакетах.
Vitest работает в ESM нативно. Плата одна — декораторы: esbuild не умеет `emitDecoratorMetadata`,
поэтому подключается SWC.

```ts
// vitest.config.ts
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    swc.vite({
      jsc: {
        target: 'es2022',
        parser: { syntax: 'typescript', decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
      },
    }),
  ],
  test: {
    globals: true,
    environment: 'node',
    pool: 'forks',
    include: ['src/**/*.spec.ts'],
    setupFiles: ['test/setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
  },
});
```

```ts
// test/setup.ts
import 'reflect-metadata';
```

Интеграционные тесты — отдельный `vitest.int.config.ts` (`include: ['test/**/*.int-spec.ts']`,
`fileParallelism: false`, `hookTimeout: 180_000`): Testcontainers поднимает контейнеры.

Если команда всё же выберет Jest — это возможно (ts-jest ESM preset + `--experimental-vm-modules`),
но тогда §7.1 переписывается целиком, а риск «тихо сломанный DI в тестах» остаётся. Проверяется
спайком S8: unit-тест, который резолвит сервис с зависимостью через конструктор.

### 7.2. Три уровня тестов

| Уровень | Что проверяет | Конфиг | Файлы |
|---|---|---|---|
| Unit | сущности, переходы статусов, `Money`, комиссия, сборка поискового документа | `vitest.config.ts` | `*.spec.ts` рядом с кодом |
| Integration | репозитории на реальной БД: атомарный резерв, CHECK, уникальные индексы, транзакции, outbox | `vitest.int.config.ts` | `test/**/*.int-spec.ts` |
| E2E | HTTP-сценарии на поднятом приложении с `FakePaymentProvider` | `vitest.e2e.config.ts` | `test/e2e/*.e2e-spec.ts` |

Testcontainers: `pgvector/pgvector:pg18` (образ **с** расширением `vector`), `redis:7.4`,
`minio/minio`. Контейнеры стартуют один раз на файл через `globalSetup`, миграции применяются
программно (`execSync('npx prisma migrate deploy')` с `DATABASE_URL` контейнера).

### 7.3. Docker

```dockerfile
# syntax=docker/dockerfile:1.7
FROM node:24-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS build
COPY prisma.config.ts tsconfig.json tsconfig.build.json ./
COPY prisma ./prisma
COPY src ./src
RUN npx prisma generate && npx tsc -p tsconfig.build.json

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN useradd --create-home --shell /usr/sbin/nologin app
COPY --from=build /app/package.json /app/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
USER app
EXPOSE 3000
CMD ["node", "--enable-source-maps", "dist/main.js"]
```

Почему `bookworm-slim`, а не alpine: `sharp` и `@node-rs/argon2` поставляются prebuilt под glibc;
на musl они либо требуют сборки, либо падают в рантайме. Это закрывает риск R6 из v2.1.

Миграции **не** запускаются в `CMD`: `prisma migrate deploy` — отдельный шаг деплоя из build-образа
(там есть CLI). Иначе при двух репликах API миграции стартуют одновременно.

### 7.4. ESM smoke-проверки этапа 0

| Проверка | Команда | Ожидание |
|---|---|---|
| Сборка | `npm run build` | `dist/main.js` — ESM, source map рядом |
| Запуск | `node dist/main.js` | приложение поднялось, `/api/health/ready` = 200 |
| Prisma-клиент | `node -e "import('./dist/generated/prisma/client.js').then(m=>console.log(!!m.PrismaClient))"` | `true` |
| DI в тестах | `npm test` | unit-тест с внедрением зависимости проходит (не `undefined`) |
| Границы | `npm run depcruise` | 0 нарушений |
| Скрипты | `node scripts/check-schema-isolation.ts` | работает без флагов |

## 8. Структура репозитория и границы модулей

### 8.1. Дерево

```
art_shop/
├── prisma.config.ts
├── prisma/
│   ├── schema/{base,identity,users,media,shops,catalog,shipping,cart,orders,payments,reviews,search,platform}.prisma
│   └── migrations/
├── scripts/
│   ├── check-schema-isolation.ts
│   └── backfill-search.ts
├── src/
│   ├── main.ts
│   ├── worker.ts                 # отдельный процесс воркеров (этап 19+)
│   ├── app.module.ts
│   ├── generated/prisma/         # в .gitignore
│   ├── shared/
│   │   ├── kernel/               # config, logger, errors, result, money, web, idempotency
│   │   ├── contracts/            # типы событий между модулями
│   │   ├── database/             # PrismaModule, PrismaService, транзакционный хелпер
│   │   ├── queue/                # BullModule, OutboxDispatcher, базовые процессоры
│   │   └── testing/              # in-memory репозитории, фабрики
│   └── modules/<name>/
│       ├── domain/               # <entity>.entity.ts, <entity>.repository.ts, errors/, ports/, events/
│       ├── application/          # <use-case>.use-case.ts, dto/
│       ├── infrastructure/       # prisma-*.repository.ts, adapters/, queue/
│       ├── presentation/         # *.controller.ts, <name>.module.ts
│       └── index.ts              # единственная публичная точка входа
└── test/{e2e,integration}
```

### 8.2. Правила изоляции и их проверка

| Правило | Проверка в CI |
|---|---|
| Нет `@relation` между разными `@@schema` | `scripts/check-schema-isolation.ts` — парсит `*.prisma`, строит граф моделей, падает при связи через схемы |
| Модуль импортирует только `index.js` другого модуля | dependency-cruiser `no-cross-module-internals` |
| Нет циклов между модулями | dependency-cruiser `no-circular` |
| `PrismaService` только в `infrastructure/` | ESLint `no-restricted-imports` + dependency-cruiser |
| `domain/` не зависит от Nest и Prisma | ESLint по маске `src/modules/*/domain/**` |
| `@prisma/client` не импортируется | ESLint (клиент — только из `src/generated/prisma`) |
| `db push`, `createRequire`, `process.env` вне `config/` | grep-правила в `npm run check` |
| Относительные импорты с `.js` | ловит сам `tsc` (`moduleResolution: NodeNext`) + ESLint `import/extensions` |
| Один `index.ts` на модуль, без «внутренних» реэкспортов | ревью + `no-cross-module-internals` |

```js
// .dependency-cruiser.cjs (фрагмент)
module.exports = {
  forbidden: [
    {
      name: 'no-cross-module-internals',
      severity: 'error',
      from: { path: '^src/modules/([^/]+)/' },
      to: { path: '^src/modules/(?!\\1)[^/]+/(domain|application|infrastructure|presentation)/' },
    },
    { name: 'no-circular', severity: 'error', from: {}, to: { circular: true } },
    {
      name: 'domain-is-pure',
      severity: 'error',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: { path: 'node_modules/(@nestjs|@prisma)' },
    },
    {
      name: 'prisma-only-in-infrastructure',
      severity: 'error',
      from: { pathNot: '^src/(shared/database|modules/[^/]+/infrastructure)/' },
      to: { path: '^src/shared/database/' },
    },
  ],
  options: { tsConfig: { fileName: 'tsconfig.json' }, doNotFollow: { path: 'node_modules' } },
};
```

Конфиг — `.cjs`, а не `.js`: dependency-cruiser надёжно читает CJS-конфиг из ESM-проекта, и это
единственный `require` в репозитории, который разрешён.

### 8.3. Что считается границей модуля

Модуль владеет своими таблицами и единственный, кто в них пишет. Другой модуль получает данные
только двумя способами:

1. **синхронный запрос** к публичному сервису (`catalog.getSellableVariants(ids)`);
2. **собственная проекция** (read model), построенная из событий (`search.ProductSearchDoc`,
   `shops.Shop.ratingAvg`, `orders.Order.payoutStatus`).

Чтение чужой таблицы запрещено даже «только на чтение»: иначе модуль не вынести в сервис.

### 8.4. Готовность модуля к выносу

1. Все таблицы в своей PG-схеме, никто другой в них не пишет.
2. Все входы — HTTP-контроллеры и подписки на события; выходы — публичный сервис и события.
3. Нет распределённых транзакций: согласованность держится статусами и идемпотентными повторами.

Первые кандидаты на вынос: `search` (нагрузка на чтение и векторный индекс), `media` (трафик в S3),
`payments` (безопасность). `orders` выносится последним: он связывает всех.

## 9. События, деньги, идемпотентность

### 9.1. Принцип доставки: Outbox → BullMQ, без исключений

В v2.1 события публиковались через `EventEmitter2` «после коммита». Это давало три дыры:
падение процесса между `COMMIT` и публикацией теряло событие; подписчик в другом процессе ничего
не получал; синхронные слушатели тормозили HTTP-ответ.

В 3.0 правило одно и оно не имеет исключений:

```
транзакция (данные + OutboxEvent) ──COMMIT──► OutboxDispatcher ──► BullMQ domain-events ──► обработчики
```

- Событие пишется **в той же транзакции**, что и изменение данных. Нет транзакции — нет события.
- `OutboxDispatcher` (интервал 1 с, `FOR UPDATE SKIP LOCKED`) публикует неопубликованное в очередь
  `domain-events`. `jobId = eventId`, поэтому повторная постановка не создаёт дубль.
- Обработчики живут в воркерах; в процессе API тоже запускается воркер этой очереди (на старте —
  чтобы не держать второй процесс; на этапе 19 API может оставить только producer).
- `EventEmitter2` остаётся, но **только для локальных хуков внутри одного модуля** (инвалидация
  кеша, метрики). Межмодульных подписок через него нет.

Свойства, которые из этого следуют:

| Свойство | Значение | Как компенсируется |
|---|---|---|
| Гарантия | at-least-once | `ProcessedEvent(consumer, eventId)` — повтор игнорируется |
| Порядок | не гарантирован между разными типами | переходы статусов валидируются таблицей переходов; проекции — по `version` |
| Задержка | десятки миллисекунд | для checkout безразлично; для `payment-expiry` — BullMQ delayed job |
| Потеря | невозможна после `COMMIT` | `OutboxEvent` остаётся в БД, пока не опубликован |

`OutboxEvent` и `ProcessedEvent` живут в схеме `platform` и чистятся `retention-cleanup`.

### 9.2. Контракты событий

Типы — в `shared/contracts`, по одному файлу на домен, версия в имени типа:

```ts
// src/shared/contracts/catalog.events.ts
export interface ProductPublishedV1 {
  eventId: string;
  type: 'product.published';
  version: 1;
  occurredAt: string;          // ISO
  productId: string;
  shopId: string;
  snapshot: ProductSnapshot;   // полный снимок, без «догадайся сам»
}

export type CatalogEvent = ProductPublishedV1 | ProductUpdatedV1 | ProductHiddenV1 | ProductDeletedV1;
```

Правила контрактов:

- только примитивы и снимки, никаких сущностей Prisma;
- `eventId` генерируется при записи в outbox (UUIDv7) и не меняется;
- новая несовместимая форма — новый тип `*.V2`, старый обработчик живёт до backfill;
- события — **факты в прошедшем времени** (`product.published`), не команды.

### 9.3. Деньги

- Все суммы — `Int` в копейках, суффикс `Minor`. `BigInt` — только агрегаты; в JSON сериализуется
  реплейсером из kernel (`BigInt.prototype.toJSON` не патчим).
- Ставки — целые **bps**: `commissionRateBps = 1000` (10%), `Decimal` в деньгах запрещён.
- Value-object `Money` в `shared/kernel/money`:

```ts
export class Money {
  private constructor(readonly minor: number) {}

  static fromMinor(minor: number): Money {
    if (!Number.isSafeInteger(minor)) throw new Error('MONEY_NOT_SAFE_INTEGER');
    return new Money(minor);
  }

  add(other: Money): Money { return Money.fromMinor(this.minor + other.minor); }
  sub(other: Money): Money { return Money.fromMinor(this.minor - other.minor); }

  /** ceil в пользу платформы, без float */
  static feeOf(amountMinor: number, bps: number): Money {
    const raw = amountMinor * bps;               // < 2^53: 2.1e9 * 10000
    const fee = Math.floor(raw / 10000) + (raw % 10000 === 0 ? 0 : 1);
    return Money.fromMinor(fee);
  }
}
```

- Инварианты в БД (§17.5): `totalMinor = itemsTotalMinor + shippingCostMinor`,
  `platformFeeMinor + sellerPayoutMinor = totalMinor`, `commissionRateBps BETWEEN 0 AND 10000`.
- Комиссия считается один раз при создании заказа и фиксируется; пересчёт запрещён.

### 9.4. Идемпотентность

| Сценарий | Механизм | Ключ |
|---|---|---|
| `POST /api/checkout`, `POST /api/orders/:id/pay` | `IdempotencyRecord(scope, key, requestHash, response, expiresAt)` | заголовок `Idempotency-Key` |
| Создание платежа у провайдера | `Payment.idempotencyKey @unique` | `order:{orderId}:v{attempt}` |
| Выплата мастеру | `Payout.idempotencyKey @unique` | `payout:{orderId}:v{attempt}` |
| Вебхуки | `WebhookEvent(provider, externalEventId)` | id от провайдера |
| Обработка доменных событий | `ProcessedEvent(consumer, eventId)` | `consumer + eventId` |
| Задачи BullMQ | `jobId` = бизнес-ключ | `auto-complete:{orderId}` |

Правила:

- `IdempotencyRecord` — единственный источник истины. `Checkout` ссылается на него
  (`idempotencyRecordId @unique`), а не хранит свой ключ.
- окно идемпотентности — 24 часа, `expiresAt` и чистится `retention-cleanup`;
- тот же `Idempotency-Key` с другим `requestHash` → `409 IDEMPOTENCY_KEY_REUSED`;
- повторная оплата после истечения увеличивает `attempt`, а не переиспользует ключ;
- сохраняется именно **ответ**, а не «признак выполнения»: повтор должен вернуть тот же JSON.

## 10. Аутентификация, ошибки, конфигурация, логи

### 10.1. Токены и сессии

| Механизм | Параметр | Примечание |
|---|---|---|
| Access JWT | 15 мин, cookie `at`, httpOnly | в payload `sub`, `roles`, `sid` |
| Refresh | 30 дней, cookie `rt`, httpOnly | в БД только `sha256(token)`, поле `tokenHash` |
| Ротация | новая запись `RefreshSession` в том же `familyId` | старый токен помечается `rotatedAt` |
| Повторное использование старого | отзыв всей семьи | признак кражи |
| CSRF | cookie `csrf` (не httpOnly) + заголовок `X-CSRF-Token` | сравнение на всех не-GET |
| Cookie-флаги | `httpOnly`, `SameSite=Lax`, `Secure` в проде, `Domain` из конфига | в dev порт не важен — same-site по host |

Требование к домену: **API и фронт в проде на одном сайте** (`example.ru` + `api.example.ru`).
`SameSite=Lax` не отправится с другого сайта; `SameSite=None` в этом стеке не нужен и только
расширяет поверхность атаки. Это ограничение зафиксировано решением №32 и проверяется на этапе 19.

Пароли — `argon2id` через `@node-rs/argon2` (`memoryCost` по умолчанию библиотеки, `timeCost: 3`,
`parallelism: 1`, пересчёт при изменении параметров). Пароль не логируется нигде, включая ошибки
валидации (в ошибке — только имя поля).

Роли: `BUYER` (по умолчанию), `SELLER` (при создании мастерской), `ADMIN` (вручную).
Роли лежат в JWT, но на чувствительных операциях (выплаты, скрытие товара, ручной возврат)
перепроверяются по БД. Владение ресурсом проверяется в use-case
(`assertShopOwner(shopId, userId)`), а не только гардом: гард не знает, чей это `shopId`.

Rate limit: `@nestjs/throttler` 6.x с Redis-хранилищем.

| Область | Лимит |
|---|---|
| Логин по email | 10 попыток / 15 мин, затем блокировка на 15 мин |
| Логин по IP | 30 попыток / 15 мин |
| Регистрация | 5 / час на IP |
| Поиск по фото | 10 / мин на пользователя |
| Остальные мутации | 120 / мин на пользователя |
| Публичные GET | 300 / мин на IP |

### 10.2. Ошибки

`DomainError` с машиночитаемым кодом; use-case возвращает `Result<T, DomainError>`; контроллер
не содержит доменной логики.

| Код семейства | HTTP | Примеры |
|---|---|---|
| `NOT_FOUND` | 404 | `ORDER_NOT_FOUND`, `PRODUCT_NOT_FOUND` |
| `CONFLICT` | 409 | `INSUFFICIENT_STOCK`, `PRICE_CHANGED`, `IDEMPOTENCY_KEY_REUSED` |
| `FORBIDDEN` | 403 | `NOT_SHOP_OWNER`, `ROLE_REQUIRED` |
| `VALIDATION` | 422 | `QTY_LIMIT_EXCEEDED`, `CART_EMPTY` |
| `PRECONDITION` | 412 | `ORDER_NOT_PAYABLE`, `INVALID_STATUS_TRANSITION` |
| `UNAUTHORIZED` | 401 | `SESSION_REVOKED`, `INVALID_CREDENTIALS` |
| `RATE_LIMITED` | 429 | `TOO_MANY_REQUESTS` |

Тело ошибки единое: `{ code, message, details?, requestId }`. `message` — на русском, для
пользователя; `code` — для кода. Неизвестное исключение → `500 INTERNAL_ERROR` без деталей,
детали только в лог с `requestId`.

### 10.3. Конфигурация

`@nestjs/config` + **zod**-схема, проверяемая на старте: приложение не поднимается с неполным
конфигом. Один модуль `shared/kernel/config`, один тип `AppConfig`, никаких `process.env` в коде
(запрещено линтом вне `config/` и `prisma.config.ts`).

```ts
// src/shared/kernel/config/index.ts
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  API_PREFIX: z.string().default('api'),
  APP_PUBLIC_URL: z.string().url(),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  PAYMENT_PROVIDER: z.enum(['fake', 'yookassa']).default('fake'),
  PAYMENT_FAKE_MODE: z.enum(['auto', 'manual']).default('auto'),
  AI_BASE_URL: z.string().url(),
  AI_API_KEY: z.string().min(1),
  EMBEDDING_MODEL: z.string().min(1),
  EMBEDDING_DIMENSIONS: z.coerce.number().int().positive(),
  COMMISSION_RATE_BPS: z.coerce.number().int().min(0).max(10000).default(1000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});

export type AppConfig = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`INVALID_CONFIG: ${parsed.error.issues.map((i) => i.path.join('.')).join(', ')}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.PAYMENT_PROVIDER === 'fake') {
    throw new Error('FAKE_PAYMENTS_FORBIDDEN_IN_PRODUCTION');
  }
  return parsed.data;
}
```

Секреты — только из окружения. Ключи провайдеров и AI никогда не попадают в клиентский бандл
(на фронт отдаётся только `APP_PUBLIC_URL` и признак тестового режима).

### 10.4. Логи

- `pino` + `nestjs-pino`, JSON, уровень из конфига.
- Обязательные поля: `requestId`, `module`, `useCase`, `durationMs`, `userId?`.
- `requestId` — из `x-request-id` либо UUIDv7; хранится в `nestjs-cls`, возвращается в ответе.
- Маскирование: `req.headers.authorization`, `req.headers.cookie`, `*.password`, `*.token`,
  `*.email`, `*.phone` — через `redact`.
- `Json`-поля с PII (`shippingAddress`, `sellerContacts`, `buyerContacts`) **не логируются целиком**:
  только факт наличия и город. Это правило важнее `redact`, потому что ключи внутри JSON динамические.
- Один use-case — одна строка лога по завершении (`LoggingInterceptor`), ошибки — с `code`,
  но без тела запроса.

## 11. Модули и границы ответственности

### 11.1. Сводная таблица

| Модуль | Владеет таблицами | Публичный API (ключевое) | Публикует | Слушает |
|---|---|---|---|---|
| `shared/kernel` | `platform.PlatformSetting`, `platform.IdempotencyRecord`, `platform.ProcessedEvent`, `platform.Notification` | config, logger, `Money`, `Result`, `DomainError`, guards, `IdempotencyService`, `QueueService` | — | — |
| `shared/queue` | `platform.OutboxEvent` | `OutboxDispatcher`, базовые процессоры | — | — |
| `identity` | `identity.*` | `register`, `login`, `refresh`, `logout`, `revokeSessions`, `grantRole`, `getAccount` | `account.registered`, `account.role.granted` | — |
| `users` | `users.*` | `getProfile`, `updateProfile`, `listAddresses`, `createAddress`, `setDefaultAddress`, `getAddressForCheckout` | `user.profile.updated` | `account.registered` |
| `media` | `media.*` | `createUploadIntent`, `confirmUpload`, `getPublicUrls`, `attach`, `delete` | `media.ready` | — |
| `shops` | `shops.*` | `createShop`, `getShop`, `getShopByOwner`, `assertActive`, `updateShop`, `applyRatingProjection` | `shop.created`, `shop.activated` | `review.rating.changed` |
| `catalog` | `catalog.*` | `createProduct`, `updateProduct`, `publishProduct`, `listProducts`, `getProductCard`, `getSellableVariants`, `reserve`, `commitReservation`, `releaseReservation` | `product.published`, `product.updated`, `product.hidden`, `product.deleted` | `order.paid`, `order.cancelled` |
| `shipping` | `shipping.*` | `listMethods(shopId)`, `quote(shopId, itemsTotalMinor)`, `getMethodSnapshot` | — | — |
| `cart` | `cart.*` | `getCart`, `addItem`, `updateQty`, `removeItem`, `mergeFromLocal`, `getCheckoutSnapshot` | — | `product.hidden`, `product.deleted` |
| `orders` | `orders.*` | `checkout`, `getOrder`, `listMyOrders`, `listShopOrders`, `ship`, `confirmDelivery`, `cancel`, `markPayoutStatus` | `order.created`, `order.paid`, `order.shipped`, `order.completed`, `order.cancelled`, `order.refunded` | `payment.succeeded`, `payment.failed`, `payout.succeeded`, `payout.failed` |
| `payments` | `payments.*` | `createPaymentForOrder`, `refund`, `releasePayout`, `canAcceptPayments`, `handleWebhook`, `reconcile` | `payment.succeeded`, `payment.failed`, `payout.succeeded`, `payout.failed` | `order.completed`, `order.cancelled` |
| `reviews` | `reviews.*` | `createReview`, `replyToReview`, `listProductReviews`, `listShopReviews`, `hideReview`, `getRating` | `review.created`, `review.updated`, `review.rating.changed` | `order.completed` |
| `search` | `search.*` | `searchByText`, `findSimilar`, `searchByImage`, `reindexProduct`, `backfill` | — | `product.*`, `review.rating.changed` |
| `admin` | `platform.AdminAction` | скрытие товара/отзыва, `payoutHold`, ручной возврат, сверка | `admin.action.performed` | — |

### 11.2. Пояснения

**kernel** — четыре явные части: `config`, `errors` + `result`, `infra` (Prisma, Redis, BullMQ, S3),
`web` (guards, interceptors, filters, pagination). Всё в kernel обязано быть доменно-нейтральным:
появилось знание о заказе или товаре — это уже модуль.

**identity** и **users** разделены намеренно: `identity` — аутентификация (пароль, сессии, роли),
`users` — профиль и адреса. Разные жизненные циклы и разные требования к защите данных;
`identity` не знает ни одного поля профиля.

**media** — presigned upload: клиент получает `PUT`-URL и ключ, грузит файл напрямую в S3,
затем `confirm`. Сервер проверяет размер и **реальный MIME по содержимому** (`file-type`), а не по
заголовку от клиента, ставит в очередь `media-processing` (миниатюры через `sharp`), после чего
публикует `media.ready`. Модуль не знает, для чего файл: связь хранит потребитель
(`ProductImage.mediaId`). Отдельный сценарий `SEARCH_QUERY` — временные загрузки с TTL.

**shops** — одна мастерская на пользователя. Хранит `slug`, статус, `vacationUntil` (отпуск →
товары не продаются), `isHidden`. Реквизиты для выплат **не хранит** — они в `payments`
(`SellerPayoutDestination`). Рейтинг — проекция из `reviews`.

**catalog** — категории, товары, варианты, остатки, резервы. Единственный, кто пишет в `catalog.*`.
Подробности §14.

**shipping** — справочник способов доставки мастера (фиксированные тарифы, DBS), включая самовывоз.
`quote` — чистая функция от `itemsTotalMinor` и метода. При checkout результат **снимком** кладётся
в заказ: изменение тарифа не меняет старые заказы.

**cart** — корзина в БД после логина и в localStorage до него. При входе `mergeFromLocal`
с пересчётом цен. В `CartItem` — снимки названия/цены/обложки для быстрого рендера, но checkout
всегда перечитывает каталог: изменившаяся цена → `409 PRICE_CHANGED` со списком позиций.
Корзина **не** резервирует остатки.

**orders** — оркестратор оформления. Платёжной логики не содержит: держит порт `PaymentProvider`
и слушает события. Подробности §12.

**payments** — единственный модуль, знающий провайдера. Сделка, платёж, возврат, выплата, вебхуки,
сверка. Подробности §13.

**reviews** — отзыв только по завершённому заказу, один на позицию (`Review.orderItemId @unique`).
Владеет агрегатами рейтинга — единственным источником истины (§14.6).

**search** — проекция каталога для чтения + векторный и полнотекстовый поиск. Никогда не читает
`catalog.*`: строит документ из снимка в событии `product.*`. Подробности §15.

**admin** — не «бэк-офис вообще», а фиксированный набор операций с обязательной записью в
`AdminAction` (кто, что, почему). Отдельный модуль, чтобы админ-права не расползались по доменам.

## 12. Домен заказов

### 12.1. Статусы

`OrderStatus`: `PENDING_PAYMENT → PAID → SHIPPED → COMPLETED`, терминальные `CANCELLED` и `REFUNDED`.

`REFUNDED` отдельно от `CANCELLED`, потому что при Безопасной сделке возврат после отправки — другой
процесс: деньги возвращаются со сделки, мастер уже мог понести расходы. В отчётности и в UI это
разные события.

Отдельно от статуса живёт `payoutStatus` (`NONE | PENDING | PAID | FAILED`) — проекция событий
`payout.*`. Статус заказа отвечает на вопрос «где товар», `payoutStatus` — «где деньги мастера».
Выплата может пройти позже завершения заказа и не должна менять его статус.

### 12.2. Таблица переходов (единственное место, где она описана)

| Из | В | Кто инициирует | Условия | Событие |
|---|---|---|---|---|
| `PENDING_PAYMENT` | `PAID` | `payment.succeeded` | сумма совпадает с `totalMinor` | `order.paid` |
| `PENDING_PAYMENT` | `CANCELLED` | покупатель, `payment-expiry`, `payment.failed` | — | `order.cancelled` |
| `PAID` | `SHIPPED` | мастер (`ship`) | `trackingNumber` либо `isPickupSnapshot` | `order.shipped` |
| `PAID` | `CANCELLED` | мастер, `ship-deadline` | возврат выполнен или не требовался | `order.cancelled` |
| `PAID` | `REFUNDED` | админ после отправки/оплаты | `Refund.SUCCEEDED` | `order.refunded` |
| `SHIPPED` | `COMPLETED` | покупатель (`confirmDelivery`), `auto-complete` | `payoutHold = false` | `order.completed` |
| `SHIPPED` | `REFUNDED` | админ | `Refund.SUCCEEDED` | `order.refunded` |
| `COMPLETED` | `REFUNDED` | админ (спор) | `Refund.SUCCEEDED` | `order.refunded` |

Любой другой переход → `412 INVALID_STATUS_TRANSITION`. Переход выполняется условным UPDATE
(`WHERE id = $1 AND status = $2`), поэтому гонка двух обработчиков заканчивается тем, что второй
получает 0 строк и тихо выходит.

### 12.3. Алгоритм checkout

Порядок фиксирован; отступление от него — источник «двойных заказов» и «проданных последних штук».

1. Проверить `Idempotency-Key`, взять/создать `IdempotencyRecord(scope = 'checkout')`.
2. Прочитать корзину, сгруппировать позиции по `shopId` (один заказ = одна мастерская).
3. Для каждой мастерской: `shops.assertActive(shopId)` → `shipping.quote(...)` → пересчёт итогов
   по **актуальному** каталогу. Расхождение цены → `409 PRICE_CHANGED` со списком позиций.
4. Открыть транзакцию: `Checkout` (`PENDING`) + N `Order` + `OrderItem` (снимки) +
   `OrderStatusHistory` + резервы (`catalog.reserve`) + `OutboxEvent(order.created)`.
5. Если хотя бы один резерв не удался — откат всей транзакции, `409 INSUFFICIENT_STOCK`
   с перечнем позиций. Частичных заказов не бывает.
6. После коммита: очистить корзину, поставить `payment-expiry`, вызвать
   `PaymentProvider.createPayment` для каждого заказа.
7. Вернуть заказы со ссылками на оплату (по одной на заказ) и сохранить ответ в `IdempotencyRecord`.

Требования:

- вызов провайдера — **вне** транзакции (внешний вызов внутри транзакции держит блокировки);
- если создание платежа упало, заказ остаётся `PENDING_PAYMENT`, `payment-reconcile` и повторный
  `POST /api/orders/:id/pay` доводят его до платежа;
- `Checkout` завершается (`COMPLETED`/`FAILED`) после обработки всех заказов, время жизни — 24 часа;
- ответ API не зависит от скорости обработчиков событий (они в очереди).

### 12.4. Таймеры

| Задача | Ставится | Срабатывает | Действие |
|---|---|---|---|
| `payment-expiry` | checkout | + `payment_ttl_minutes` (30) | всё ещё `PENDING_PAYMENT` → отмена + снятие резерва |
| `ship-deadline` | `order.paid` | `paidAt + leadTimeDays + ship_grace_days (3)` | нет отправки → возврат + `CANCELLED` |
| `auto-complete` | `order.shipped` | `shippedAt + autocomplete_days (14)` | `payoutHold = false` → `COMPLETED` |
| `deal-expiry-guard` | `order.paid` | `dealExpiresAt − 3д` | алерт админу |
| `payout-retry` | `payout.failed` | экспонента, до 5 попыток | повтор выплаты, затем алерт |

Все задачи идемпотентны: перед действием перечитывается актуальный статус, изменение — условным
UPDATE. `jobId` — бизнес-ключ (`auto-complete:{orderId}`), повторная постановка не создаёт дубль.

В dev сроки задаются в `PlatformSetting` (1 минута / 1 день / 0 дней), иначе проверка просрочек
занимает полмесяца. Значения — часть конфигурации БД, а не кода.

### 12.5. Нумерация

`HM-2026-000123` выдаёт последовательность PostgreSQL `orders.order_number_seq`, а не `count()+1`:
счётчик в приложении даёт дубли при параллельных запросах. Номер присваивается в той же
транзакции, что и создание заказа, и уникален глобально (`@unique`).

### 12.6. Контакты и приватность

- `buyerContacts` заполняется при checkout (имя, телефон).
- `sellerContacts` (имя мастера, телефон, адрес возврата) заполняется только на `PAID` и
  очищается при `CANCELLED` до отправки — контакты раскрываются после оплаты (решение №23).
- Чат отсутствует: переписка вне платформы, платформа не хранит её.

## 13. Домен платежей: Безопасная сделка

> **Режим MVP.** Реальный провайдер заменён заглушкой: покупатель нажимает «Оформить заказ» и платёж
> считается прошедшим. Ниже — целевой контур (так это работает с ЮKassa); §13.7 описывает заглушку
> и почему она проходит тот же путь. Заказы, таймеры, выплаты и отзывы разницы не видят: они знают
> только события `payment.*` и `payout.*`.

### 13.1. Сопоставление объектов

| Наш объект | Объект ЮKassa | Комментарий |
|---|---|---|
| `PaymentDeal` | `deal` | `type = safe_deal`, `fee_moment`, `settlements` |
| `Payment` | `payment` | создаётся с `deal.id`, `capture = true` |
| `Payout` | `payout` | создаётся с `deal_id`, сумма = `sellerPayoutMinor` |
| `Refund` | `refund` | по `payment_id`, уменьшает баланс сделки |
| `WebhookEvent` | `notification` | входящие уведомления, проверка подлинности |

### 13.2. Последовательность

```
orders                     payments                        ЮKassa
  │ checkout()                 │                               │
  ├──createPaymentForOrder────►│                               │
  │                            ├─ POST /deals (safe_deal)─────►│
  │                            │◄────────────── deal.id ───────┤
  │                            ├─ POST /payments (+deal.id)───►│
  │◄── confirmationUrl ────────┤◄──────────────────────────────┤
  │                            │◄── webhook payment.succeeded ─┤  (или опрос раз в 2 мин)
  │◄── payment.succeeded ──────┤  status=SUCCEEDED, deal=ACTIVE│
  │  → PAID                    │                               │
  │ ... ship ... confirm ...   │                               │
  ├──releasePayout(orderId)───►│                               │
  │                            ├─ POST /payouts (+deal_id)────►│
  │                            │◄──────────────── succeeded ───┤
  │◄── payout.succeeded ───────┤  деньги у мастера             │
  │  payoutStatus=PAID         │                               │
```

Стрелки `payment.succeeded` / `payout.succeeded` — события **через Outbox и BullMQ** (§9.1), а не
прямой вызов: `payments` не импортирует `orders`.

### 13.3. Порт и адаптер

```ts
// src/modules/orders/domain/ports/payment-provider.port.ts
export interface PaymentIntent {
  orderId: string;
  amountMinor: number;
  platformFeeMinor: number;
  shopId: string;
  idempotencyKey: string;
  returnUrl: string;
  description: string;
}

export interface PaymentIntentResult {
  providerDealId: string | null;
  providerPaymentId: string;
  status: 'PENDING' | 'REQUIRES_ACTION' | 'SUCCEEDED' | 'FAILED';
  confirmationUrl?: string;
  dealExpiresAt?: Date;
}

export interface PayoutResult {
  providerPayoutId: string;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
}

export abstract class PaymentProvider {
  abstract createPayment(intent: PaymentIntent): Promise<PaymentIntentResult>;
  abstract refund(
    orderId: string,
    amountMinor: number,
    reason: string,
  ): Promise<{ providerRefundId: string }>;
  abstract releasePayout(orderId: string, amountMinor: number): Promise<PayoutResult>;
  abstract canAcceptPayments(): Promise<boolean>;
}
```

Правила:

- порт объявлен в `orders/domain` и экспортируется через `orders/index.js`; параметры — только
  примитивы и снимки, `payments` не запрашивает данные у `orders`;
- адаптеры `FakePaymentProvider` и `YooKassaDealProvider` — в `payments/infrastructure/adapters`;
- зависимость идёт `payments → orders`, никогда наоборот; контракты событий — в `shared/contracts`;
- привязка — динамический модуль `OrdersModule.forRoot({ paymentProvider: PaymentsModule })`,
  `AppModule` — единственный composition root, знающий обе стороны;
- выбор провайдера — конфиг (`PAYMENT_PROVIDER`), а не ветвление в коде.

### 13.4. Правила денег

| Ситуация | Что происходит |
|---|---|
| Покупатель оплатил | `Payment.SUCCEEDED`; комиссия удерживается сразу (`fee_moment = payment_succeeded`), остаток зачисляется на баланс сделки |
| Покупатель отменил до оплаты | платёж не создан или отменён, резерв снят |
| Мастер отменил после оплаты | полный `refund`, сделка закрывается, заказ `CANCELLED` |
| Мастер не отправил в срок | автоматический полный возврат, `CANCELLED`, причина в `cancelReason` |
| Покупатель подтвердил | `releasePayout` на `sellerPayoutMinor` |
| 14 дней без подтверждения | то же, если `payoutHold = false` |
| Спор после отправки | админ ставит `payoutHold = true`, разбирается, затем возврат или снятие холда |
| Выплата не прошла | `Payout.FAILED`, повтор до 5 раз, алерт; заказ остаётся `COMPLETED`, `payoutStatus = FAILED` |

Частичный возврат допустим, пока сделка не закрыта: `Refund` с суммой меньше полной, выплата мастера
уменьшается. Сумма возвратов не может превышать платёж; проверка живёт в use-case под
`SELECT ... FOR UPDATE` по платежу (простым CHECK не выражается).

### 13.5. Сверка (`payment-reconcile`)

Вебхуки в локальной сети недоступны, поэтому основной механизм на старте — опрос. Раз в 2 минуты:

1. Выбрать платежи в `CREATED`/`REQUIRES_ACTION` старше 1 минуты.
2. `GET /payments/{id}`; при расхождении — обновить статус и опубликовать событие через outbox.
3. То же для `PaymentDeal` (статус, срок) и `Payout` (`PENDING` дольше 10 минут).
4. Не более 100 объектов за проход, с паузой — чтобы не упереться в лимиты провайдера.

Сверка идемпотентна: событие публикуется только при фактической смене статуса. На этапе 19
добавляются вебхуки, но сверка остаётся страховкой от потерянных уведомлений.

### 13.6. Безопасность вебхуков

- проверка подлинности: allowlist IP провайдера **и** перезапрос объекта через `GET` перед
  применением (телу уведомления не доверяем);
- дедупликация: `WebhookEvent(provider, externalEventId)`;
- ответ `200` немедленно, обработка — в очереди; провайдер повторяет при 5xx, это нормально;
- в логах нет сумм и тел уведомлений в открытом виде, сохраняется нормализованный payload.

### 13.7. Заглушка оплаты (MVP)

**Путь.** `POST /api/checkout` → заказы в `PENDING_PAYMENT`, резервы, `payment-expiry` → `orders`
вызывает `PaymentProvider.createPayment` (`FakePaymentProvider`) → создаётся `PaymentDeal`
(`provider = "fake"`, `status = ACTIVE`, `providerDealId = "fake-deal-…"`) и `Payment`
(`status = SUCCEEDED`, `providerPaymentId = "fake-pay-…"`, `paidAt = now`) → в outbox пишется
`payment.succeeded` → обработчик в `orders` переводит заказ в `PAID`, ставит `ship-deadline`
и `auto-complete`, раскрывает контакты.

| Режим `PAYMENT_FAKE_MODE` | Поведение | Для чего |
|---|---|---|
| `auto` (по умолчанию) | платёж успешен сразу, ссылка на оплату не нужна | разработка, демо, сквозной сценарий |
| `manual` | платёж `REQUIRES_ACTION`, `confirmationUrl` ведёт на dev-страницу с кнопками «Оплатить», «Отклонить», «Вернуть» | проверка отмен, просрочки, возврата и спора: в `auto` эти ветки недостижимы |

**Чего заглушка не делает:** не ходит в сеть и не требует ключей; не создаёт выплату сама (она
появляется по команде `releasePayout` и сразу получает `SUCCEEDED`); не попадает в финансовые отчёты
(`provider = "fake"`); не регистрирует `payment-reconcile` и вебхуки.

**Правила безопасности:**

- старт падает, если `NODE_ENV=production` и `PAYMENT_PROVIDER=fake`, — без «флага разрешения»
  (реализовано в `loadConfig`, §10.3);
- все отчёты и метрики фильтруют `provider <> 'fake'`;
- постоянный баннер «ТЕСТОВЫЙ РЕЖИМ ОПЛАТЫ» в интерфейсе мастера и в админке;
- эндпоинты `/api/dev/payments/*` существуют только при `PAYMENT_PROVIDER=fake`.

**Что проверяется на заглушке:** весь путь заказа, резервы, таймеры, статусы, выплаты, отзывы,
идемпотентность, поведение при гонке за последний экземпляр.

**Что проверить нельзя:** реальные списания и холды, поведение провайдера при сбоях, вебхуки,
фискализация, срок жизни сделки. Это этап 8 и спайки S3/S4.

**Переход на ЮKassa** — `PAYMENT_PROVIDER=yookassa` плюс новый адаптер. `orders`, таймеры,
уведомления и фронтенд не меняются; заглушка остаётся для e2e.

## 14. Домен каталога

### 14.1. Товар и варианты

Вариант обязателен всегда (решение №25): у товара есть хотя бы один вариант, по умолчанию — `isDefault`.
Цена, остаток и срок изготовления живут на варианте; на товаре — `priceFromMinor` (минимум по
активным вариантам) для листинга и сортировки.

| Поле | Где | Смысл |
|---|---|---|
| `priceMinor` | вариант | цена продажи конкретной комбинации |
| `stockQty` | вариант | `null` = безлимит (`MADE_TO_ORDER`) |
| `reservedQty` | вариант | сколько зарезервировано активными заказами |
| `leadTimeDays` | вариант, фолбэк на товар | срок изготовления |
| `priceFromMinor` | товар | проекция минимума по активным вариантам |

`priceFromMinor` пересчитывается в той же транзакции, что и изменение варианта. Он не участвует
в расчёте денег никогда — только в листинге и сортировке.

Атрибуты варианта — `Json` свободными парами «название-значение» (`{"Цвет":"терракота"}`).
Фильтры по конкретным осям в MVP не поддерживаются; если понадобятся — появится отдельная таблица
значений (вопрос 5, §23).

### 14.2. Остатки и резервы

Модель: `stockQty` (null = безлимит), `reservedQty`, `version` (оптимистичная блокировка).

Резервирование — **одним условным UPDATE**, без `SELECT ... FOR UPDATE` и без чтения в приложении:

```sql
UPDATE "catalog"."ProductVariant"
   SET "reservedQty" = "reservedQty" + $qty,
       "version"     = "version" + 1
 WHERE "id" = $variantId
   AND "isActive" = true
   AND ("stockQty" IS NULL OR "stockQty" - "reservedQty" >= $qty)
RETURNING "version";
```

Ноль обновлённых строк означает «не хватает остатка». Проверка и запись атомарны в рамках строки,
поэтому гонка двух покупателей невозможна, а блокировка не удерживается на время сетевых вызовов.

Жизненный цикл:

| Событие | `StockReservation.status` | Влияние на счётчики |
|---|---|---|
| checkout | `ACTIVE`, `expiresAt = now + ttl` | `reservedQty += qty` |
| `order.paid` | `COMMITTED` | `reservedQty -= qty`, `stockQty -= qty`, `StockMovement(delta = -qty)` |
| `payment.failed`, отмена, истечение | `RELEASED` / `EXPIRED` | `reservedQty -= qty` |

Правила:

- для `MADE_TO_ORDER` (`stockQty IS NULL`) резерв **не создаётся**: нет ограничения и нет счётчиков;
  ограничение — не более 10 единиц одного варианта в заказе;
- **переключение варианта на безлимит разрешено только при `reservedQty = 0`** — иначе списание
  остатка при оплате упадёт на `stockQty = null`;
- переход `COMMITTED` выполняется условным UPDATE `WHERE id = $1 AND status = 'ACTIVE'`, поэтому
  повторная доставка `order.paid` (at-least-once) ничего не ломает;
- `reservation-sweeper` (раз в 5 минут) закрывает просроченные `ACTIVE` — страховка на случай,
  если `payment-expiry` потерялся.

### 14.3. Публикация и модерация

- Публикация сразу, без премодерации. Условия: ≥1 фото, `priceFromMinor > 0`, категория-лист,
  `leadTimeDays` заполнен.
- Скрытие (`isHidden`, `hiddenReason`) — админ или автоматика. Товар остаётся в БД, исчезает из
  листинга, поиска и корзины (событие `product.hidden`).
- Архивация (`ARCHIVED`) — действие мастера. Оформленные заказы не затрагиваются: в `OrderItem`
  лежат снимки, а не ссылки.

### 14.4. Категории

Дерево через `parentId` + материализованный путь `path` (`/deko/tekstil/pledy`). `path` нужен для
выборки поддерева одним `LIKE 'prefix%'` и для URL. Пересчёт при перемещении узла — транзакционная
операция по поддереву (категорий мало). Глубина ограничена 3 уровнями.

### 14.5. Листинг и фильтры

- Пагинация cursor-based по `(publishedAt, id)`; `OFFSET` только в админке.
- Фильтры: категория (с поддеревом), цена, срок изготовления, `inStock`, материалы, рейтинг, город.
- Сортировки: новизна, цена, рейтинг, популярность (счётчик — проекция из заказов).
- Полнотекстовый поиск по каталогу **не дублируется**: им занимается `search`. Каталог отдаёт
  только структурированные выборки.

### 14.6. Рейтинг: единственный источник истины

- Истина — `reviews.RatingAggregate(subjectType, subjectId)`, `subjectType ∈ {PRODUCT, SHOP}`.
- `reviews` пересчитывает агрегат при создании/скрытии/удалении отзыва и публикует
  `review.rating.changed` с `{ subjectType, subjectId, ratingAvg, reviewsCount, version }`.
- `shops` и `search` применяют проекцию **только если `version` больше сохранённой** — защита от
  доставки не по порядку (порядок BullMQ не гарантирует).
- `Shop.ratingAvg` руками не меняется нигде, кроме обработчика события.
- Рейтинг товара в листинге берётся из `search.ProductSearchDoc`: каталог не джойнит чужую таблицу.

## 15. Домен поиска и эмбеддингов

### 15.1. Одно векторное пространство

AI-шлюз (AITunnel `https://api.aitunnel.ru/v1`, OpenAI-совместимый) даёт эмбеддинги только для
текста, поэтому «поиск по фото» строится через описание:

```
фото ──► vision-модель (chat/completions, image_url) ──► текстовое описание
                                                              │
                                                              ▼
                                              /embeddings (та же модель, что и для текста)
                                                              │
                                                              ▼
                                                     vector(1536) в одной таблице
```

Это единственный способ получить сравнимые векторы без второй модели. Плюс: «похожие изделия»
работают без вызова vision на каждый запрос — векторы уже лежат в БД.

Ограничение принимается осознанно: качество поиска по фото зависит от качества описания. Промпт
фиксирован («опиши предмет, материал, цвет, фактуру, стиль, назначение; без воды, 40–60 слов,
на русском»), его версия хранится вместе с `caption` — при улучшении промпта подписи пересчитываются.

### 15.2. Поисковый документ

`ProductSearchDoc` собирается из снимка в событии `product.*` и **не** читается из `catalog.*`.

```
{title}
{category.path → человекочитаемые названия}
{description}
Материалы: {materials.join(', ')}
Теги: {tags.join(', ')}
Варианты: {variant titles}
Фото: {caption[0..2]}
```

`sourceHash` = sha256 от этого текста + id модели + версии промпта. Если хэш не изменился —
эмбеддинг не пересчитывается. Правка цены или остатка не дергает модель: это экономит деньги и время.

### 15.3. Пайплайн

```
product.published/updated ──► EmbeddingJob(TEXT) ──► воркер:
                                 1. собрать документ (товар + варианты + подписи фото)
                                 2. посчитать sourceHash
                                 3. если изменился → embeddings
                                 4. upsert ProductSearchDoc + ProductEmbedding
                                 5. обновить tsv (to_tsvector('russian', ...))

product.published/updated (mediaId[]) ──► EmbeddingJob(CAPTION) на каждый mediaId ──► воркер:
                                 1. дождаться MediaAsset в статусе READY (иначе отложить)
                                 2. получить файл из S3
                                 3. vision → caption (+ версия промпта)
                                 4. upsert ProductImageCaption
                                 5. поставить TEXT-задачу (документ изменился)
```

Подписи ставятся из снимка товара, а не из события `media.ready`: в событии медиа нет `productId`,
и `search` пришлось бы угадывать владельца. Файл, не привязанный к товару, в индекс не попадает.

Свойства очереди:

- `concurrency = 1` для CAPTION — не упираться в rate limit провайдера;
- `attempts = 5`, экспоненциальный backoff, затем `FAILED` + алерт;
- дедупликация по `jobId = embedding:{kind}:{productId}:{mediaId?}`;
- backfill — CLI-скрипт `scripts/backfill-search.ts`, пачки по 100.

### 15.4. Порты AI

```ts
// src/modules/search/domain/ports/embedding-provider.port.ts
export interface EmbeddingProvider {
  readonly model: string;
  readonly dimensions: number;
  embed(texts: string[]): Promise<number[][]>;
}

// src/modules/search/domain/ports/vision-provider.port.ts
export interface VisionProvider {
  readonly model: string;
  readonly promptVersion: string;
  describe(image: { bytes: Uint8Array; mimeType: string }): Promise<string>;
}
```

Правила:

- `domain` не знает про HTTP, ретраи и заголовки — только типы;
- адаптеры в `infrastructure/adapters` (`AiTunnelEmbeddingProvider`, `AiTunnelVisionProvider`);
- провайдер выбирается конфигом (`AI_BASE_URL`, `AI_API_KEY`, `EMBEDDING_MODEL`), а не кодом:
  смена шлюза на другой OpenAI-совместимый — правка `.env`;
- тесты используют `FakeEmbeddingProvider` с детерминированными векторами.

### 15.5. Запросы

| Сценарий | Реализация |
|---|---|
| Текстовый поиск | эмбеддинг запроса → `ORDER BY embedding <=> $1 LIMIT 50` с фильтрами `isPublished`, `isHidden`, категория, цена |
| Похожие изделия | готовый вектор товара, `<=>` к остальным, исключая сам товар и товары той же мастерской |
| Поиск по фото | временная загрузка `SEARCH_QUERY` → vision → эмбеддинг → тот же запрос |
| Гибрид (по умолчанию) | объединение FTS и вектора через RRF (`1/(k+rank)`, `k = 60`): «плед из шерсти» находит и точные совпадения, и семантически близкие |

Порог: `1 - (embedding <=> $1) >= 0.75` для «похожих» (косинусная близость); для поиска порог не
применяется, но результаты ниже 0.6 уходят в конец выдачи.

Фильтры применяются в SQL **до** сортировки по вектору. При HNSW это принципиально: фильтрация
после ANN-поиска даёт пустые страницы.

### 15.6. Индексы и производительность

- до 5–10 тыс. товаров — точный перебор (`seq scan` на 50k × 1536 — десятки миллисекунд, индекс
  только мешает recall);
- далее HNSW: `m = 16`, `ef_construction = 64`, `vector_cosine_ops`, `ef_search = 100`;
  pgvector допускает HNSW для `vector` до 2000 измерений, 1536 проходит;
- pgvector 0.8 умеет **iterative index scan** — третий вариант между «фильтр до ANN» и «фильтр
  после ANN»; включать при жёстких фильтрах, проверяется спайком S7;
- построение HNSW требует памяти: `maintenance_work_mem ≥ 64 MB` на индекс, контейнеру — `--shm-size`;
- `tsv` — обычная колонка, обновляется проектором; GIN-индекс создаётся вручную (§17.9).

### 15.7. Стоимость и деградация

- эмбеддинг считается один раз на изменение документа, не на просмотр;
- vision вызывается один раз на фото (при загрузке), не на каждый поиск;
- поиск по фото — самая дорогая операция, поэтому rate limit 10/мин на пользователя;
- шлюз недоступен → текстовый поиск деградирует до FTS, «похожие» — до выборки по категории и тегам;
  флаг `degraded: true` в ответе, без 500-х;
- размерность зафиксирована в конфиге и в колонке `model`: смена модели на другую размерность —
  миграция типа колонки + полный backfill, плановая операция, не «на лету».

## 16. Схема моделей Prisma

### 16.1. Конвенции

- `id String @id @default(uuid(7))` — UUIDv7: сортируем по времени, локальность B-tree лучше v4.
- `createdAt DateTime @default(now())`, `updatedAt DateTime @updatedAt` — во всех моделях.
- Деньги — `Int` с суффиксом `Minor`. Ставки — целые **bps** (`commissionRateBps`).
  `Decimal` допускается только для `ratingAvg` (не деньги), на границе домена — `toNumber()`.
- Межмодульные ссылки — `String` без `@relation`, всегда с индексом: `userId`, `shopId`, `productId`,
  `orderId`, `mediaId`, `variantId`.
- Внутридоменные связи — обычные `@relation` с явным `onDelete`.
- Каждый домен — своя PG-схема через `@@schema("...")`; все enum тоже получают `@@schema`.
- `@@map`/`@map` не используем: имена таблиц и колонок = имена моделей и полей. Иначе запросы
  в §17 и в `$queryRaw` расходятся со схемой.
- Партиальные уникальные индексы и CHECK-ограничения — только в SQL-миграциях (§17).
- `*Snapshot` в имени поля = значение, зафиксированное в момент события, не ссылка.

### 16.2. identity — аккаунты, сессии, роли

```prisma
enum AccountStatus { ACTIVE BLOCKED DELETED               @@schema("identity") }
enum Role          { BUYER SELLER ADMIN                   @@schema("identity") }
enum TokenPurpose  { EMAIL_VERIFY PASSWORD_RESET          @@schema("identity") }

model Account {
  id               String        @id @default(uuid(7))
  email            String        @unique
  passwordHash     String
  status           AccountStatus @default(ACTIVE)
  emailVerifiedAt  DateTime?
  lastLoginAt      DateTime?
  failedLoginCount Int           @default(0)
  lockedUntil      DateTime?
  createdAt        DateTime      @default(now())
  updatedAt        DateTime      @updatedAt

  roles    AccountRole[]
  sessions RefreshSession[]
  tokens   VerificationToken[]

  @@index([status])
  @@schema("identity")
}

model AccountRole {
  accountId String
  role      Role
  grantedAt DateTime @default(now())
  account   Account  @relation(fields: [accountId], references: [id], onDelete: Cascade)

  @@id([accountId, role])
  @@schema("identity")
}

model RefreshSession {
  id         String    @id @default(uuid(7))
  accountId  String
  familyId   String                        // семейство токенов: ротация в рамках семьи
  tokenHash  String    @unique             // sha256(token), сам токен не хранится
  userAgent  String?
  ip         String?
  expiresAt  DateTime
  rotatedAt  DateTime?
  revokedAt  DateTime?
  createdAt  DateTime  @default(now())
  account    Account   @relation(fields: [accountId], references: [id], onDelete: Cascade)

  @@index([accountId, familyId])
  @@index([expiresAt])
  @@schema("identity")
}

model VerificationToken {
  id        String       @id @default(uuid(7))
  accountId String
  purpose   TokenPurpose
  tokenHash String       @unique
  expiresAt DateTime
  usedAt    DateTime?
  createdAt DateTime     @default(now())
  account   Account      @relation(fields: [accountId], references: [id], onDelete: Cascade)

  @@index([accountId, purpose])
  @@schema("identity")
}
```

Комментарии:

- `tokenHash`, а не токен: дамп БД не должен давать возможность войти.
- `familyId` — не «для красоты»: повторное использование старого refresh-токена отзывает всю семью,
  потому что это признак кражи.
- `failedLoginCount` + `lockedUntil` — счётчики брутфорса живут в БД, чтобы блокировка переживала
  перезапуск процесса и работала на нескольких репликах.
- `VerificationToken` удаляется через 24 часа после использования (`retention-cleanup`).

### 16.3. users — профиль и адреса

```prisma
enum ProfileStatus { ACTIVE DELETED                          @@schema("users") }

model Profile {
  id            String        @id @default(uuid(7))
  accountId     String        @unique
  firstName     String?
  lastName      String?
  displayName   String?
  phone         String?
  avatarMediaId String?
  status        ProfileStatus @default(ACTIVE)
  createdAt     DateTime      @default(now())
  updatedAt     DateTime      @updatedAt

  addresses UserAddress[]

  @@index([status])
  @@schema("users")
}

model UserAddress {
  id            String   @id @default(uuid(7))
  profileId     String
  label         String?
  recipientName String
  phone         String                       // нормализованный +7XXXXXXXXXX
  country       String   @default("RU")
  region        String
  city          String
  street        String
  house         String
  apartment     String?
  postalCode    String
  lat           Float?
  lng           Float?
  isDefault     Boolean  @default(false)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
  profile       Profile  @relation(fields: [profileId], references: [id], onDelete: Cascade)

  @@index([profileId])
  @@schema("users")
}
```

- Телефон нормализуется в DTO до записи (`+7XXXXXXXXXX`), иначе CHECK начнёт отбивать корректные
  номера с пробелами и скобками.
- Удаление аккаунта: `Profile.status = DELETED`, персональные поля обнуляются, история заказов
  остаётся в обезличенном виде (требование бухгалтерии и споров).

### 16.4. media — файлы и производные

```prisma
enum MediaStatus  { PENDING UPLOADED READY FAILED DELETED   @@schema("media") }
enum MediaPurpose { PRODUCT AVATAR REVIEW SEARCH_QUERY SHOP @@schema("media") }

model MediaAsset {
  id             String       @id @default(uuid(7))
  ownerUserId    String?
  purpose        MediaPurpose
  storageKey     String       @unique
  bucket         String
  mimeType       String                      // определён по содержимому (file-type)
  sizeBytes      Int
  width          Int?
  height         Int?
  checksumSha256 String?
  status         MediaStatus  @default(PENDING)
  expiresAt      DateTime?                   // для SEARCH_QUERY: удалить после TTL
  createdAt      DateTime     @default(now())
  updatedAt      DateTime     @updatedAt

  derivatives MediaDerivative[]

  @@index([ownerUserId, purpose])
  @@index([status, createdAt])
  @@index([expiresAt])
  @@schema("media")
}

model MediaDerivative {
  id         String     @id @default(uuid(7))
  mediaId    String
  kind       String                          // thumb_320 | thumb_800 | watermarked
  storageKey String     @unique
  width      Int
  height     Int
  createdAt  DateTime   @default(now())
  media      MediaAsset @relation(fields: [mediaId], references: [id], onDelete: Cascade)

  @@unique([mediaId, kind])
  @@schema("media")
}
```

- `mimeType` определяется по содержимому, а не по заголовку от клиента; изображения перекодируются
  через `sharp` — это снимает EXIF и полиглоты.
- `SEARCH_QUERY` живёт по TTL и не привязывается к товару; `media-cleanup` удаляет и запись, и объект.

### 16.5. shops — мастерская

```prisma
enum ShopStatus { DRAFT ACTIVE SUSPENDED CLOSED               @@schema("shops") }

model Shop {
  id              String     @id @default(uuid(7))
  ownerUserId     String     @unique
  slug            String     @unique
  name            String
  description     String?
  city            String?
  logoMediaId     String?
  coverMediaId    String?
  status          ShopStatus @default(DRAFT)
  isHidden        Boolean    @default(false)
  hiddenReason    String?
  vacationUntil   DateTime?
  ratingAvg       Decimal?   @db.Decimal(3, 2)   // проекция из reviews
  ratingCount     Int        @default(0)
  ratingVersion   Int        @default(0)          // защита от доставки не по порядку
  createdAt       DateTime   @default(now())
  updatedAt       DateTime   @updatedAt

  @@index([status, isHidden])
  @@index([city])
  @@schema("shops")
}
```

- `ownerUserId @unique` — одна мастерская на пользователя (решение №1).
- `vacationUntil` — мастер в отпуске: товары не продаются, витрина доступна.
- Реквизиты выплат здесь **не хранятся**: они в `payments.SellerPayoutDestination`.
- `ratingAvg` меняется только обработчиком `review.rating.changed` и только при большем `version`.

### 16.6. catalog — категории, товары, варианты, остатки

```prisma
enum ProductStatus       { DRAFT PUBLISHED ARCHIVED             @@schema("catalog") }
enum ReservationStatus   { ACTIVE COMMITTED RELEASED EXPIRED    @@schema("catalog") }
enum StockMovementReason { ORDER_PAID ORDER_CANCELLED MANUAL_ADJUSTMENT RETURN @@schema("catalog") }

model Category {
  id        String     @id @default(uuid(7))
  parentId  String?
  slug      String     @unique
  name      String
  path      String
  depth     Int        @default(0)
  position  Int        @default(0)
  isActive  Boolean    @default(true)
  createdAt DateTime   @default(now())
  updatedAt DateTime   @updatedAt
  parent    Category?  @relation("CategoryTree", fields: [parentId], references: [id], onDelete: Restrict)
  children  Category[] @relation("CategoryTree")
  products  Product[]

  @@index([parentId, position])
  @@index([path])
  @@schema("catalog")
}

model Product {
  id             String        @id @default(uuid(7))
  shopId         String
  categoryId     String
  slug           String
  title          String
  description    String
  materials      String[]
  tags           String[]
  status         ProductStatus @default(DRAFT)
  isHidden       Boolean       @default(false)
  hiddenReason   String?
  publishedAt    DateTime?
  priceFromMinor Int
  leadTimeDays   Int?
  ratingAvg      Decimal?      @db.Decimal(3, 2)
  ratingCount    Int           @default(0)
  ratingVersion  Int           @default(0)
  viewsCount     Int           @default(0)
  salesCount     Int           @default(0)
  createdAt      DateTime      @default(now())
  updatedAt      DateTime      @updatedAt
  category       Category      @relation(fields: [categoryId], references: [id], onDelete: Restrict)
  variants       ProductVariant[]
  images         ProductImage[]

  @@unique([shopId, slug])
  @@index([categoryId, status, publishedAt])
  @@index([status, isHidden, priceFromMinor])
  @@index([shopId, status])
  @@schema("catalog")
}

model ProductVariant {
  id                  String   @id @default(uuid(7))
  productId           String
  sku                 String?
  title               String
  attributes          Json     @default("{}")
  priceMinor          Int
  compareAtPriceMinor Int?
  stockQty            Int?                       // null = безлимит (MADE_TO_ORDER)
  reservedQty         Int      @default(0)
  version             Int      @default(1)
  isDefault           Boolean  @default(false)
  isActive            Boolean  @default(true)
  leadTimeDays        Int?
  weightGrams         Int?
  createdAt           DateTime @default(now())
  updatedAt           DateTime @updatedAt
  product             Product  @relation(fields: [productId], references: [id], onDelete: Cascade)
  reservations        StockReservation[]
  movements           StockMovement[]

  @@unique([productId, title])
  @@index([productId, isActive])
  @@schema("catalog")
}

model ProductImage {
  id        String   @id @default(uuid(7))
  productId String
  mediaId   String
  position  Int      @default(0)
  isCover   Boolean  @default(false)
  alt       String?
  createdAt DateTime @default(now())
  product   Product  @relation(fields: [productId], references: [id], onDelete: Cascade)

  @@index([productId, position])
  @@index([mediaId])
  @@schema("catalog")
}

model StockReservation {
  id          String            @id @default(uuid(7))
  variantId   String
  orderId     String
  orderItemId String
  qty         Int
  status      ReservationStatus @default(ACTIVE)
  expiresAt   DateTime
  createdAt   DateTime          @default(now())
  committedAt DateTime?
  releasedAt  DateTime?
  variant     ProductVariant    @relation(fields: [variantId], references: [id], onDelete: Restrict)

  @@index([variantId, status])
  @@index([orderId])
  @@index([status, expiresAt])
  @@schema("catalog")
}

model StockMovement {
  id          String              @id @default(uuid(7))
  variantId   String
  delta       Int                                    // отрицательный — списание
  reason      StockMovementReason
  orderId     String?
  actorUserId String?
  note        String?
  createdAt   DateTime            @default(now())
  variant     ProductVariant      @relation(fields: [variantId], references: [id], onDelete: Restrict)

  @@index([variantId, createdAt])
  @@index([orderId])
  @@schema("catalog")
}
```

Почему `StockMovement` обязателен: без журнала «куда делся остаток» любой спор с мастером
превращается в расследование. `StockReservation` и `StockMovement` пишутся только `catalog`.

### 16.7. shipping — способы доставки

```prisma
model DeliveryMethod {
  id            String   @id @default(uuid(7))
  shopId        String
  name          String                       // «СДЭК до пункта выдачи»
  carrier       String?
  priceMinor    Int
  freeFromMinor Int?                         // бесплатно от суммы
  isPickup      Boolean  @default(false)     // самовывоз
  estimatedDays Int?
  isActive      Boolean  @default(true)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  @@index([shopId, isActive])
  @@schema("shipping")
}
```

`isPickup` — источник `Order.isPickupSnapshot` при checkout. Тариф фиксированный (решение №13),
расчёт — чистая функция, результат снимком попадает в заказ.

### 16.8. cart — корзина

```prisma
model Cart {
  id        String     @id @default(uuid(7))
  userId    String     @unique
  currency  String     @default("RUB")
  createdAt DateTime   @default(now())
  updatedAt DateTime   @updatedAt
  items     CartItem[]

  @@schema("cart")
}

model CartItem {
  id                   String   @id @default(uuid(7))
  cartId               String
  productId            String
  variantId            String
  shopId               String
  qty                  Int
  titleSnapshot        String
  variantTitleSnapshot String
  priceMinorSnapshot   Int
  coverMediaIdSnapshot String?
  isAvailable          Boolean  @default(true)
  createdAt            DateTime @default(now())
  updatedAt            DateTime @updatedAt
  cart                 Cart     @relation(fields: [cartId], references: [id], onDelete: Cascade)

  @@unique([cartId, variantId])
  @@index([shopId])
  @@schema("cart")
}
```

- Снимки нужны для быстрого рендера, но checkout **всегда** перечитывает каталог.
- `isAvailable = false` ставится обработчиком `product.hidden` / `product.deleted`; позиция не
  блокирует корзину, но требует явного удаления перед оформлением.
- Корзина не резервирует остатки: резерв только на checkout (§14.2).

### 16.9. orders — оформление, заказы, история

```prisma
enum OrderStatus    { PENDING_PAYMENT PAID SHIPPED COMPLETED CANCELLED REFUNDED @@schema("orders") }
enum PayoutStatus   { NONE PENDING PAID FAILED                                 @@schema("orders") }
enum CheckoutStatus { PENDING COMPLETED FAILED                                 @@schema("orders") }
enum ActorType      { BUYER SELLER ADMIN SYSTEM                                @@schema("orders") }

model Checkout {
  id                  String         @id @default(uuid(7))
  buyerUserId         String
  idempotencyRecordId String         @unique
  totalMinor          Int
  status              CheckoutStatus @default(PENDING)
  expiresAt           DateTime
  createdAt           DateTime       @default(now())
  updatedAt           DateTime       @updatedAt
  orders              Order[]

  @@index([buyerUserId, createdAt])
  @@index([status, expiresAt])
  @@schema("orders")
}

model Order {
  id                  String       @id @default(uuid(7))
  number              String       @unique            // HM-2026-000123
  checkoutId          String
  buyerUserId         String
  shopId              String
  status              OrderStatus  @default(PENDING_PAYMENT)
  payoutStatus        PayoutStatus @default(NONE)
  currency            String       @default("RUB")

  itemsTotalMinor     Int
  shippingCostMinor   Int
  totalMinor          Int
  commissionRateBps   Int                              // 1000 = 10.00%
  platformFeeMinor    Int
  sellerPayoutMinor   Int

  shippingMethodId    String?
  shippingMethodName  String
  isPickupSnapshot    Boolean      @default(false)
  shippingAddress     Json?
  shippingNotes       String?
  buyerContacts       Json?
  sellerContacts      Json?
  carrierName         String?
  trackingNumber      String?

  shipDeadlineAt      DateTime?
  autoCompleteAt      DateTime?
  payoutHold          Boolean      @default(false)
  payoutHoldReason    String?

  paidAt              DateTime?
  shippedAt           DateTime?
  completedAt         DateTime?
  cancelledAt         DateTime?
  refundedAt          DateTime?
  cancelReason        String?

  createdAt           DateTime     @default(now())
  updatedAt           DateTime     @updatedAt

  checkout            Checkout     @relation(fields: [checkoutId], references: [id], onDelete: Restrict)
  items               OrderItem[]
  history             OrderStatusHistory[]

  @@index([buyerUserId, status, createdAt])
  @@index([shopId, status, createdAt])
  @@index([status, shipDeadlineAt])
  @@index([status, autoCompleteAt])
  @@index([payoutStatus])
  @@schema("orders")
}

model OrderItem {
  id                   String   @id @default(uuid(7))
  orderId              String
  productId            String
  variantId            String
  titleSnapshot        String
  variantTitleSnapshot String
  variantAttributes    Json
  skuSnapshot          String?
  coverMediaIdSnapshot String?
  unitPriceMinor       Int
  qty                  Int
  lineTotalMinor       Int
  leadTimeDays         Int
  createdAt            DateTime @default(now())
  order                Order    @relation(fields: [orderId], references: [id], onDelete: Cascade)

  @@index([orderId])
  @@index([productId])
  @@schema("orders")
}

model OrderStatusHistory {
  id         String      @id @default(uuid(7))
  orderId    String
  fromStatus OrderStatus?
  toStatus   OrderStatus
  actorType  ActorType
  actorId    String?
  reason     String?
  meta       Json?
  createdAt  DateTime    @default(now())
  order      Order       @relation(fields: [orderId], references: [id], onDelete: Cascade)

  @@index([orderId, createdAt, id])
  @@schema("orders")
}
```

Отличия от v2.1 и почему:

- `commissionRateBps Int` вместо `Decimal(4,2)` — целые числа в домене денег (T17);
- `isPickupSnapshot` — иначе CHECK «`SHIPPED` требует трек» навсегда блокирует самовывоз (№31);
- `idempotencyRecordId @unique` — один источник идемпотентности вместо двух (T8);
- `CheckoutStatus` — enum вместо `String`;
- индекс истории включает `id`: при равных `createdAt` порядок иначе нестабилен;
- `itemsTotalMinor` и `shippingCostMinor` хранятся отдельно: комиссия берётся только с товаров,
  и это правило должно быть видно в данных, а не выводиться заново при каждом отчёте.

### 16.10. payments — сделки, платежи, возвраты, выплаты

```prisma
enum PaymentStatus        { CREATED REQUIRES_ACTION SUCCEEDED FAILED CANCELLED REFUNDED @@schema("payments") }
enum DealStatus           { OPENED ACTIVE CLOSED CANCELLED                              @@schema("payments") }
enum ProviderPayoutStatus { PENDING SUCCEEDED FAILED CANCELLED                          @@schema("payments") }
enum RefundStatus         { PENDING SUCCEEDED FAILED                                    @@schema("payments") }
enum PayoutDestinationType { CARD SBP WALLET                                           @@schema("payments") }

model PaymentDeal {
  id             String     @id @default(uuid(7))
  orderId        String     @unique
  provider       String                       // fake | yookassa
  providerDealId String     @unique
  status         DealStatus @default(OPENED)
  feeMoment      String     @default("payment_succeeded")
  amountMinor    Int
  feeMinor       Int
  expiresAt      DateTime?
  closedAt       DateTime?
  createdAt      DateTime   @default(now())
  updatedAt      DateTime   @updatedAt

  @@index([status, expiresAt])
  @@index([provider])
  @@schema("payments")
}

model Payment {
  id                    String        @id @default(uuid(7))
  dealId                String
  orderId               String        @unique          // один платёж на заказ
  provider              String
  providerPaymentId     String?       @unique
  status                PaymentStatus @default(CREATED)
  amountMinor           Int
  platformFeeMinor      Int
  sellerPayoutMinor     Int
  idempotencyKey        String        @unique          // order:{orderId}:v{attempt}
  attempt               Int           @default(1)
  confirmationUrl       String?
  failureReason         String?
  paidAt                DateTime?
  createdAt             DateTime      @default(now())
  updatedAt             DateTime      @updatedAt

  refunds               Refund[]

  @@index([status, createdAt])
  @@index([orderId])
  @@schema("payments")
}

model Refund {
  id               String       @id @default(uuid(7))
  paymentId        String
  providerRefundId String?      @unique
  amountMinor      Int
  reason           String
  status           RefundStatus @default(PENDING)
  idempotencyKey   String       @unique
  createdAt        DateTime     @default(now())
  updatedAt        DateTime     @updatedAt
  payment          Payment      @relation(fields: [paymentId], references: [id], onDelete: Restrict)

  @@index([paymentId])
  @@index([status])
  @@schema("payments")
}

model Payout {
  id                  String                @id @default(uuid(7))
  orderId             String
  destinationId       String
  provider            String
  providerPayoutId    String?               @unique
  status              ProviderPayoutStatus  @default(PENDING)
  amountMinor         Int
  idempotencyKey      String                @unique   // payout:{orderId}:v{attempt}
  attempt             Int                   @default(1)
  attempts            Int                   @default(0)
  failureReason       String?
  paidAt              DateTime?
  createdAt           DateTime              @default(now())
  updatedAt           DateTime              @updatedAt

  @@index([orderId])
  @@index([status, createdAt])
  @@schema("payments")
}

model SellerPayoutDestination {
  id           String                @id @default(uuid(7))
  shopId       String                @unique
  type         PayoutDestinationType
  maskedValue  String                            // •••• 4321 / телефон СБП
  providerRef  String                            // id получателя у провайдера
  isVerified   Boolean               @default(false)
  createdAt    DateTime              @default(now())
  updatedAt    DateTime              @updatedAt

  @@schema("payments")
}

model WebhookEvent {
  id              String   @id @default(uuid(7))
  provider        String
  externalEventId String
  eventType       String
  payload         Json
  processedAt     DateTime?
  createdAt       DateTime @default(now())

  @@unique([provider, externalEventId])
  @@index([processedAt])
  @@schema("payments")
}
```

Правила:

- `PaymentDeal.orderId @unique` и `Payment.orderId @unique` — один заказ, одна сделка, один платёж.
  Повторная оплата после истечения не создаёт второй `Payment`, а увеличивает `attempt` и
  переиспользует запись (иначе `@unique` не даст жить).
- Полные реквизиты получателя выплат **не хранятся**: только `providerRef` и маска. Это и 152-ФЗ,
  и требование провайдера.
- `Payout.attempts` — счётчик попыток `payout-retry`, отдельно от `attempt` (версия идемпотентности).
- `WebhookEvent.payload` — нормализованный объект, без секретов и персональных данных.

### 16.11. reviews — отзывы и агрегаты рейтинга

```prisma
enum RatingSubjectType { PRODUCT SHOP                      @@schema("reviews") }
enum ReviewStatus      { PUBLISHED HIDDEN DELETED         @@schema("reviews") }

model Review {
  id           String             @id @default(uuid(7))
  orderItemId  String             @unique          // один отзыв на позицию заказа
  orderId      String
  productId    String
  shopId       String
  authorUserId String
  rating       Int
  text         String?
  mediaIds     String[]                            // фото отзыва
  status       ReviewStatus       @default(PUBLISHED)
  hiddenReason String?
  createdAt    DateTime           @default(now())
  updatedAt    DateTime           @updatedAt
  reply        ReviewReply?

  @@index([productId, status, createdAt])
  @@index([shopId, status, createdAt])
  @@index([authorUserId])
  @@schema("reviews")
}

model ReviewReply {
  id           String   @id @default(uuid(7))
  reviewId     String   @unique                    // один ответ мастера
  authorUserId String
  text         String
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
  review       Review   @relation(fields: [reviewId], references: [id], onDelete: Cascade)

  @@schema("reviews")
}

model RatingAggregate {
  subjectType  RatingSubjectType
  subjectId    String
  ratingAvg    Decimal @db.Decimal(3, 2)
  reviewsCount Int
  version      Int     @default(1)                 // защита от доставки не по порядку
  updatedAt    DateTime @updatedAt

  @@id([subjectType, subjectId])
  @@schema("reviews")
}
```

- Отзыв возможен только по `COMPLETED` заказу и только по своей позиции: проверка в use-case,
  уникальность — `orderItemId @unique`.
- `status = HIDDEN` не удаляет отзыв, но исключает его из агрегата; пересчёт обязателен.
- `version` увеличивается при каждом пересчёте: `shops` и `search` применяют проекцию только
  при большем значении.

### 16.12. search — проекция каталога и векторы

```prisma
enum EmbeddingJobKind   { TEXT CAPTION                      @@schema("search") }
enum EmbeddingJobStatus { PENDING RUNNING DONE FAILED       @@schema("search") }

model ProductSearchDoc {
  productId      String   @id
  shopId         String
  categoryPath   String
  title          String
  description    String
  materials      String[]
  tags           String[]
  priceFromMinor Int
  inStock        Boolean
  leadTimeDays   Int?
  ratingAvg      Decimal? @db.Decimal(3, 2)
  ratingCount    Int      @default(0)
  ratingVersion  Int      @default(0)
  isPublished    Boolean  @default(true)
  isHidden       Boolean  @default(false)
  mediaIds       String[]
  document       String                        // текст, из которого считается эмбеддинг
  tsv            Unsupported("tsvector")?      // заполняется проектором
  publishedAt    DateTime?
  updatedAt      DateTime @updatedAt

  @@index([isPublished, isHidden])
  @@index([shopId])
  @@schema("search")
}

model ProductEmbedding {
  productId  String
  model      String
  sourceHash String
  embedding  Unsupported("vector(1536)")?
  updatedAt  DateTime @updatedAt

  @@id([productId, model])
  @@index([sourceHash])
  @@schema("search")
}

model ProductImageCaption {
  productId     String
  mediaId       String
  model         String
  promptVersion String
  caption       String
  sourceHash    String
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  @@id([productId, mediaId])
  @@schema("search")
}

model EmbeddingJob {
  id         String               @id @default(uuid(7))
  dedupeKey  String               @unique          // text:{productId} | caption:{productId}:{mediaId}
  productId  String
  kind       EmbeddingJobKind
  mediaId    String?
  status     EmbeddingJobStatus   @default(PENDING)
  attempts   Int                  @default(0)
  lastError  String?
  createdAt  DateTime             @default(now())
  updatedAt  DateTime             @updatedAt

  @@index([status, createdAt])
  @@index([productId])
  @@schema("search")
}
```

Почему `dedupeKey`, а не `@@unique([productId, kind, mediaId])`: в PostgreSQL `NULL` не равен `NULL`,
поэтому уникальный индекс с nullable-колонкой **не запрещает** дубли для `TEXT`-задач. Строковый
ключ решает это без частичных индексов.

Почему `embedding` и `tsv` — `Unsupported(...)?`: Prisma не умеет читать и писать эти типы. Колонки
объявлены только для того, чтобы схема была полной, а все операции идут через `$queryRaw`/`$executeRaw`.

### 16.13. platform — настройки, идемпотентность, outbox, уведомления, аудит

```prisma
enum NotificationStatus { PENDING SENT FAILED              @@schema("platform") }

model PlatformSetting {
  key             String   @id
  value           Json
  description     String?
  updatedAt       DateTime @updatedAt
  updatedByUserId String?

  @@schema("platform")
}

model IdempotencyRecord {
  id          String   @id @default(uuid(7))
  scope       String                      // checkout | pay
  key         String
  requestHash String
  response    Json
  statusCode  Int
  expiresAt   DateTime
  createdAt   DateTime @default(now())

  @@unique([scope, key])
  @@index([expiresAt])
  @@schema("platform")
}

model OutboxEvent {
  id          String    @id @default(uuid(7))
  eventId     String    @unique
  type        String                       // product.published
  version     Int       @default(1)
  payload     Json
  occurredAt  DateTime  @default(now())
  publishedAt DateTime?
  attempts    Int       @default(0)
  lastError   String?

  @@index([publishedAt, occurredAt])
  @@schema("platform")
}

model ProcessedEvent {
  consumer    String
  eventId     String
  processedAt DateTime @default(now())

  @@id([consumer, eventId])
  @@index([processedAt])
  @@schema("platform")
}

model Notification {
  id        String             @id @default(uuid(7))
  userId    String?
  channel   String             @default("EMAIL")
  template  String
  payload   Json
  status    NotificationStatus @default(PENDING)
  sentAt    DateTime?
  error     String?
  createdAt DateTime           @default(now())

  @@index([status, createdAt])
  @@index([userId, createdAt])
  @@schema("platform")
}

model AdminAction {
  id          String   @id @default(uuid(7))
  adminUserId String
  action      String                       // hide_product | payout_hold | manual_refund
  subjectType String
  subjectId   String
  reason      String
  meta        Json?
  createdAt   DateTime @default(now())

  @@index([subjectType, subjectId])
  @@index([adminUserId, createdAt])
  @@schema("platform")
}
```

Пояснения:

- `PlatformSetting` — типизированный KeyValue (`commissionRateBps`, `payment_ttl_minutes`,
  `autocomplete_days`, `ship_grace_days`, `max_qty_per_order`). Значения валидируются при чтении,
  а не «как получится».
- `OutboxEvent.publishedAt = NULL` — единственный признак «ещё не опубликовано». Диспетчер забирает
  пачку `FOR UPDATE SKIP LOCKED`, публикует, ставит `publishedAt`. Ошибки — в `lastError` + `attempts`.
- `ProcessedEvent` — дедупликация обработчиков (at-least-once из BullMQ).
- `Notification` создаётся в транзакции бизнес-операции и отправляется очередью `email-send`.
- `AdminAction` пишется **в той же транзакции**, что и само действие: аудит без «забыли записать».

### 16.14. Что намеренно не хранится

| Не храним | Где живёт | Причина |
|---|---|---|
| Пароли в открытом виде | — | только `argon2id`-хеш |
| Refresh-токены | — | только `sha256` |
| Полные реквизиты выплат | у провайдера | 152-ФЗ, требования провайдера |
| Данные карт | у провайдера | вне PCI DSS scope |
| Переписка покупателя с мастером | вне платформы | чата нет (решение №23) |
| Логи с PII | — | маскирование + правило «Json-поля не логируются целиком» |

## 17. Ручные SQL-миграции

Prisma не умеет CHECK, частичные индексы и типы `vector`/`tsvector`. Всё это живёт в миграциях,
но не в `schema.prisma`. Правила:

1. Имена констрейнтов совпадают с именем модели и полем — так их видно в ошибках.
2. Новое ограничение добавляется отдельной миграцией, задним числом ничего не правится.
3. Внешние SQL-файлы применяются шагом деплоя (`prisma migrate deploy` + `psql -f`), а не руками.

### 17.1. Этап 0: расширение, схемы, последовательности

Первым стейтментом **первой** миграции (`prisma migrate dev --create-only --name init`):

```sql
CREATE EXTENSION IF NOT EXISTS vector SCHEMA public;

CREATE SCHEMA IF NOT EXISTS identity;
CREATE SCHEMA IF NOT EXISTS users;
CREATE SCHEMA IF NOT EXISTS media;
CREATE SCHEMA IF NOT EXISTS shops;
CREATE SCHEMA IF NOT EXISTS catalog;
CREATE SCHEMA IF NOT EXISTS shipping;
CREATE SCHEMA IF NOT EXISTS cart;
CREATE SCHEMA IF NOT EXISTS orders;
CREATE SCHEMA IF NOT EXISTS payments;
CREATE SCHEMA IF NOT EXISTS reviews;
CREATE SCHEMA IF NOT EXISTS search;
CREATE SCHEMA IF NOT EXISTS platform;

CREATE SEQUENCE IF NOT EXISTS "orders"."order_number_seq" START WITH 1 INCREMENT BY 1;
```

Почему первым: Prisma генерирует `CREATE TABLE ... "embedding" vector(1536)` в той же миграции,
и без расширения она падает — в основной БД и в shadow. Альтернатива `migrations.initShadowDb`
в `prisma.config.ts` (§6.2) нужна, если первые миграции уже применены.

### 17.2. Пользователи и адреса

```sql
ALTER TABLE "identity"."Account"
  ADD CONSTRAINT "Account_email_format_chk"
    CHECK ("email" ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$');

ALTER TABLE "identity"."RefreshSession"
  ADD CONSTRAINT "RefreshSession_expiry_after_creation_chk"
    CHECK ("expiresAt" > "createdAt");

ALTER TABLE "users"."UserAddress"
  ADD CONSTRAINT "UserAddress_phone_format_chk" CHECK ("phone" ~ '^\+7[0-9]{10}$'),
  ADD CONSTRAINT "UserAddress_lat_range_chk"    CHECK ("lat" IS NULL OR "lat" BETWEEN -90 AND 90),
  ADD CONSTRAINT "UserAddress_lng_range_chk"    CHECK ("lng" IS NULL OR "lng" BETWEEN -180 AND 180);

CREATE UNIQUE INDEX "UserAddress_profileId_default_uidx"
  ON "users"."UserAddress" ("profileId") WHERE "isDefault";
```

Телефон нормализуется в DTO (`+7XXXXXXXXXX`) до записи: CHECK проверяет результат нормализации,
а не сырой ввод — иначе он отбивает корректные номера с пробелами и скобками.

### 17.3. Каталог

```sql
ALTER TABLE "catalog"."Product"
  ADD CONSTRAINT "Product_priceFromMinor_positive_chk" CHECK ("priceFromMinor" > 0),
  ADD CONSTRAINT "Product_leadTimeDays_range_chk"      CHECK ("leadTimeDays" IS NULL OR "leadTimeDays" BETWEEN 0 AND 60),
  ADD CONSTRAINT "Product_slug_format_chk"             CHECK ("slug" ~ '^[a-z0-9-]{3,120}$'),
  ADD CONSTRAINT "Product_rating_consistent_chk"
    CHECK (("ratingAvg" IS NULL AND "ratingCount" = 0) OR ("ratingAvg" BETWEEN 1 AND 5 AND "ratingCount" > 0));

ALTER TABLE "catalog"."ProductVariant"
  ADD CONSTRAINT "ProductVariant_priceMinor_positive_chk"  CHECK ("priceMinor" > 0),
  ADD CONSTRAINT "ProductVariant_leadTimeDays_range_chk"   CHECK ("leadTimeDays" IS NULL OR "leadTimeDays" BETWEEN 0 AND 60),
  ADD CONSTRAINT "ProductVariant_stockQty_nonneg_chk"      CHECK ("stockQty" IS NULL OR "stockQty" >= 0),
  ADD CONSTRAINT "ProductVariant_reservedQty_range_chk"
    CHECK ("reservedQty" >= 0 AND ("stockQty" IS NULL OR "reservedQty" <= "stockQty")),
  ADD CONSTRAINT "ProductVariant_mto_no_reserve_chk"       CHECK ("stockQty" IS NOT NULL OR "reservedQty" = 0),
  ADD CONSTRAINT "ProductVariant_version_positive_chk"     CHECK ("version" > 0);

CREATE UNIQUE INDEX "ProductVariant_productId_default_uidx"
  ON "catalog"."ProductVariant" ("productId") WHERE "isDefault";

CREATE UNIQUE INDEX "ProductImage_productId_cover_uidx"
  ON "catalog"."ProductImage" ("productId") WHERE "isCover";

ALTER TABLE "catalog"."ProductImage"
  ADD CONSTRAINT "ProductImage_position_nonneg_chk" CHECK ("position" >= 0);

ALTER TABLE "catalog"."StockReservation"
  ADD CONSTRAINT "StockReservation_qty_positive_chk" CHECK ("qty" > 0);

ALTER TABLE "catalog"."StockMovement"
  ADD CONSTRAINT "StockMovement_delta_nonzero_chk" CHECK ("delta" <> 0);
```

`ProductVariant_mto_no_reserve_chk` — это и есть правило «переключение на безлимит только при
`reservedQty = 0`» (решение №5), но выраженное в БД, а не в голове разработчика. Без него списание
остатка при оплате падает на `stockQty = NULL`.

### 17.4. Медиа, доставка, корзина

```sql
ALTER TABLE "media"."MediaAsset"
  ADD CONSTRAINT "MediaAsset_size_positive_chk" CHECK ("sizeBytes" > 0),
  ADD CONSTRAINT "MediaAsset_mime_format_chk"   CHECK ("mimeType" ~ '^[a-z]+/[a-z0-9.+-]+$');

ALTER TABLE "shipping"."DeliveryMethod"
  ADD CONSTRAINT "DeliveryMethod_price_nonneg_chk"     CHECK ("priceMinor" >= 0),
  ADD CONSTRAINT "DeliveryMethod_freeFrom_positive_chk" CHECK ("freeFromMinor" IS NULL OR "freeFromMinor" > 0);

ALTER TABLE "cart"."CartItem"
  ADD CONSTRAINT "CartItem_qty_range_chk"       CHECK ("qty" BETWEEN 1 AND 50),
  ADD CONSTRAINT "CartItem_price_positive_chk"  CHECK ("priceMinorSnapshot" > 0);
```

### 17.5. Заказы и денежные инварианты

```sql
ALTER TABLE "orders"."Checkout"
  ADD CONSTRAINT "Checkout_total_nonneg_chk" CHECK ("totalMinor" >= 0);

ALTER TABLE "orders"."Order"
  ADD CONSTRAINT "Order_amounts_nonneg_chk"
    CHECK ("itemsTotalMinor" >= 0 AND "shippingCostMinor" >= 0
           AND "platformFeeMinor" >= 0 AND "sellerPayoutMinor" >= 0),
  ADD CONSTRAINT "Order_total_sum_chk"
    CHECK ("totalMinor" = "itemsTotalMinor" + "shippingCostMinor"),
  ADD CONSTRAINT "Order_payout_split_chk"
    CHECK ("platformFeeMinor" + "sellerPayoutMinor" = "totalMinor"),
  ADD CONSTRAINT "Order_commissionRateBps_range_chk"
    CHECK ("commissionRateBps" BETWEEN 0 AND 10000),
  ADD CONSTRAINT "Order_ship_deadline_after_paid_chk"
    CHECK ("shipDeadlineAt" IS NULL OR "paidAt" IS NULL OR "shipDeadlineAt" > "paidAt"),
  ADD CONSTRAINT "Order_tracking_when_shipped_chk"
    CHECK ("status" <> 'SHIPPED' OR "trackingNumber" IS NOT NULL OR "isPickupSnapshot"),
  ADD CONSTRAINT "Order_pickup_no_address_chk"
    CHECK (NOT "isPickupSnapshot" OR "shippingAddress" IS NULL);

ALTER TABLE "orders"."OrderItem"
  ADD CONSTRAINT "OrderItem_qty_range_chk"          CHECK ("qty" BETWEEN 1 AND 99),
  ADD CONSTRAINT "OrderItem_unitPrice_positive_chk" CHECK ("unitPriceMinor" > 0),
  ADD CONSTRAINT "OrderItem_leadTimeDays_range_chk" CHECK ("leadTimeDays" BETWEEN 0 AND 60),
  ADD CONSTRAINT "OrderItem_lineTotal_chk"
    CHECK ("lineTotalMinor"::bigint = "unitPriceMinor"::bigint * "qty"::bigint);
```

Три инварианта, которые нельзя доверять только приложению:

- `Order_total_sum_chk` — расхождение итога с суммой частей ломает сверку с провайдером;
- `Order_payout_split_chk` — комиссия плюс выплата обязаны давать ровно итог: расхождение в копейку
  означает, что деньги «потерялись» внутри платформы;
- `Order_tracking_when_shipped_chk` с исключением для самовывоза — иначе самовывоз не отправить.

### 17.6. Платежи

```sql
ALTER TABLE "payments"."PaymentDeal"
  ADD CONSTRAINT "PaymentDeal_amount_positive_chk" CHECK ("amountMinor" > 0),
  ADD CONSTRAINT "PaymentDeal_fee_range_chk"
    CHECK ("feeMinor" >= 0 AND "feeMinor" < "amountMinor");

ALTER TABLE "payments"."Payment"
  ADD CONSTRAINT "Payment_amount_positive_chk" CHECK ("amountMinor" > 0),
  ADD CONSTRAINT "Payment_fee_range_chk"
    CHECK ("platformFeeMinor" >= 0 AND "platformFeeMinor" < "amountMinor"),
  ADD CONSTRAINT "Payment_split_chk"
    CHECK ("platformFeeMinor" + "sellerPayoutMinor" = "amountMinor");

ALTER TABLE "payments"."Refund"
  ADD CONSTRAINT "Refund_amount_positive_chk" CHECK ("amountMinor" > 0);

ALTER TABLE "payments"."Payout"
  ADD CONSTRAINT "Payout_amount_positive_chk"   CHECK ("amountMinor" > 0),
  ADD CONSTRAINT "Payout_attempts_nonneg_chk"   CHECK ("attempts" >= 0 AND "attempt" >= 1);
```

«Сумма возвратов не больше платежа» не выражается простым CHECK (нужен подзапрос), поэтому живёт
в use-case `refund` под `SELECT ... FOR UPDATE` по платежу.

### 17.7. Отзывы и магазины

```sql
ALTER TABLE "reviews"."Review"
  ADD CONSTRAINT "Review_rating_range_chk"  CHECK ("rating" BETWEEN 1 AND 5),
  ADD CONSTRAINT "Review_text_length_chk"   CHECK ("text" IS NULL OR char_length("text") <= 4000);

ALTER TABLE "reviews"."RatingAggregate"
  ADD CONSTRAINT "RatingAggregate_count_nonneg_chk" CHECK ("reviewsCount" >= 0),
  ADD CONSTRAINT "RatingAggregate_avg_range_chk"    CHECK ("ratingAvg" >= 1 AND "ratingAvg" <= 5);

ALTER TABLE "shops"."Shop"
  ADD CONSTRAINT "Shop_ratingAvg_range_chk"  CHECK ("ratingAvg" IS NULL OR "ratingAvg" BETWEEN 1 AND 5),
  ADD CONSTRAINT "Shop_ratingCount_nonneg_chk" CHECK ("ratingCount" >= 0),
  ADD CONSTRAINT "Shop_slug_format_chk"      CHECK ("slug" ~ '^[a-z0-9-]{3,60}$');
```

### 17.8. Порядок применения и запрет `db push`

Единственный допустимый порядок:

```
1. prisma migrate deploy        # схема и история миграций
2. psql -f prisma/sql/constraints.sql   # если ограничения вынесены отдельно
3. prisma migrate status        # должно быть «up to date»
```

Запреты, которые проверяются в CI:

| Запрет | Проверка |
|---|---|
| `prisma db push` в скриптах и документации | поиск по репозиторию, падение при совпадении |
| `prisma migrate reset` вне локальной БД | скрипт проверяет `DATABASE_URL` на `localhost` |
| Правка уже применённых миграций | CI сравнивает `checksum` через `prisma migrate status` |
| Ручное `CREATE INDEX` в проде | все индексы только через миграции |

`db push` сносит CHECK-ограничения и частичные индексы: он приводит БД к `schema.prisma`,
а в схеме их нет по определению. Это не «стиль», это потеря денежных инвариантов.

### 17.9. Поиск: GIN и HNSW

```sql
-- полнотекстовый индекс: нужен с первого дня работы FTS
CREATE INDEX "ProductSearchDoc_tsv_gin_idx"
  ON "search"."ProductSearchDoc" USING gin ("tsv");

-- страховка, если проектор не заполнил tsv (например, при ручной вставке)
CREATE INDEX "ProductSearchDoc_document_fts_idx"
  ON "search"."ProductSearchDoc" USING gin (to_tsvector('russian', "document"));

-- HNSW: включать после 5–10k товаров, отдельной миграцией (спайк S7)
-- CREATE INDEX "ProductEmbedding_hnsw_idx"
--   ON "search"."ProductEmbedding" USING hnsw ("embedding" vector_cosine_ops)
--   WITH (m = 16, ef_construction = 64);

-- ускоряет подсчёт товаров без актуального вектора
CREATE INDEX "ProductEmbedding_sourceHash_idx"
  ON "search"."ProductEmbedding" ("sourceHash");
```

HNSW-индекс с частичным условием по модели (`WHERE "model" = '...'`) допустим, но требует пересоздания
при смене модели. До порога 5–10k товаров он не нужен и только снижает recall.

### 17.10. Drift

Prisma не отслеживает CHECK, частичные индексы и `Unsupported`-колонки: их нет в `schema.prisma`,
поэтому `migrate dev` не должна пытаться их удалять. Проверяется спайком S5:

1. создать миграцию с CHECK и частичным индексом;
2. изменить несвязанное поле в схеме;
3. убедиться, что новая миграция **не содержит** `DROP CONSTRAINT` / `DROP INDEX`.

Если drift возникает: ограничения переносятся в `prisma/sql/constraints.sql`, применяются шагом
деплоя, а схема остаётся «чистой» для Prisma. Дублирующее определение в двух местах не допускается:
либо в миграции, либо во внешнем файле.

Ещё один источник drift — `Unsupported("vector(1536)")?`: Prisma видит колонку, но не её тип. При
изменении размерности потребуется ручная миграция `ALTER TABLE ... TYPE vector(N)`, и это плановая
операция с backfill, а не «на лету».

## 18. Очереди, надёжность, безопасность

### 18.1. Очереди

| Очередь | Тип | Триггер | Действие | attempts |
|---|---|---|---|---|
| `domain-events` | обычная | OutboxDispatcher | доставка доменных событий обработчикам | 5 |
| `outbox-dispatch` | repeatable 1 с | — | публикация неопубликованных `OutboxEvent` | — |
| `payment-expiry` | delayed 30 мин | checkout | отмена неоплаченного заказа, снятие резерва | 3 |
| `payment-reconcile` | repeatable 2 мин | — | сверка платежей, сделок, выплат (не регистрируется при `fake`) | — |
| `ship-deadline` | delayed | `order.paid` | проверка отправки, автовозврат при просрочке | 3 |
| `auto-complete` | delayed 14 дн | `order.shipped` | завершение и выплата, если нет `payoutHold` | 3 |
| `deal-expiry-guard` | delayed | `order.paid` | предупреждение админу | 3 |
| `payout-retry` | delayed, экспонента | `payout.failed` | повтор выплаты | 5 |
| `embedding-text` | обычная | `product.*` | документ и вектор | 5 |
| `embedding-caption` | обычная, `concurrency = 1` | `product.*` (новые mediaId) | vision-описание фото | 5 |
| `media-processing` | обычная | `confirmUpload` | миниатюры, статус `READY` | 3 |
| `media-cleanup` | repeatable 1 ч | — | удаление непривязанных файлов и `SEARCH_QUERY` | — |
| `reservation-sweeper` | repeatable 5 мин | — | закрытие просроченных резервов | — |
| `email-send` | обычная | `Notification` | отправка письма | 5 |
| `retention-cleanup` | repeatable 1 дн | — | чистка `ProcessedEvent`, `IdempotencyRecord`, `WebhookEvent`, `OutboxEvent` | — |

Правила для всех очередей:

- `jobId` — бизнес-ключ (`auto-complete:{orderId}`, `embedding:text:{productId}`), повторная
  постановка не создаёт дубль;
- `removeOnComplete: { age: 3600, count: 1000 }`, `removeOnFail: { age: 86400 }` — иначе Redis растёт;
- `attempts` + экспоненциальный backoff (`delay 30s` → ×2), после исчерпания — dead letter +
  `Notification`/алерт;
- обработчик идемпотентен: перечитывает состояние и меняет его условным UPDATE;
- graceful shutdown: `worker.close()` по `SIGTERM`, иначе задачи зависают в `active`.

### 18.2. Redis и BullMQ: настройки, которые ломают всё, если их забыть

```ts
// src/shared/queue/redis.factory.ts
import Redis from 'ioredis';

export function createRedis(url: string): Redis {
  return new Redis(url, {
    maxRetriesPerRequest: null,   // обязательно для BullMQ Worker
    enableReadyCheck: true,
    lazyConnect: false,
  });
}
```

| Требование | Почему |
|---|---|
| `maxRetriesPerRequest: null` | иначе BullMQ бросает `MaxRetriesPerRequestError` на блокирующих командах |
| Redis **standalone** или Sentinel | BullMQ не поддерживает Redis Cluster |
| Отдельный `Redis`-экземпляр для `Queue` и для `Worker` | блокирующие команды воркера не должны занимать пул продюсера |
| `prefix` в BullMQ | общий Redis с другими приложениями |
| `enableOfflineQueue: true` (по умолчанию) | задачи не теряются при реконнекте |

### 18.3. Согласованность без распределённых транзакций

Заказ — сага. Каждый шаг идемпотентен, у каждого есть компенсация:

| Шаг | Компенсация |
|---|---|
| резерв остатка | снятие резерва (`RELEASED`) |
| создание сделки/платежа | отмена платежа, закрытие сделки |
| списание остатка при оплате | возврат остатка через `StockMovement` (только при отмене до отправки) |
| выплата мастеру | ручной возврат админом (после выплаты автоматики нет) |

Если сервис упал между шагами, состояние восстанавливается повторным запуском задачи:
`payment-reconcile` подтянет платёж, `reservation-sweeper` закроет резерв, `ship-deadline` и
`auto-complete` двигают заказ дальше.

«Зависших» заказов быть не должно — это проверяется **ночным отчётом** `ops:stuck-orders`:
заказы в нетерминальном статусе дольше ожидаемого срока, с разбивкой по причине. Такой отчёт —
единственный способ заметить, что таймер не поставился.

### 18.4. Безопасность

| Риск | Мера |
|---|---|
| Брутфорс логина | счётчики в БД (`failedLoginCount`, `lockedUntil`) + throttler по IP; одинаковая задержка ответа при неверном email и неверном пароле |
| Кража refresh-токена | в БД только `sha256`; ротация в рамках `familyId`; повторное использование старого → отзыв всей семьи |
| CSRF | double-submit cookie (`csrf` + `X-CSRF-Token`), проверка на всех не-GET, `SameSite=Lax` |
| XSS | API не рендерит HTML; пользовательский текст хранится как есть, санитайз — на фронте; CSP на фронте |
| Загрузка вредоносных файлов | presigned `PUT` с ограничением размера в политике, `file-type` по содержимому, перекодирование через `sharp` (снимает EXIF и полиглоты), приватный бакет для `SEARCH_QUERY` |
| Подделка вебхуков | allowlist IP + перезапрос объекта у провайдера |
| IDOR / перебор ресурсов | UUIDv7 вместо последовательных id + проверка владения в use-case, а не только роль |
| Mass assignment | строгая схема zod (`strict()`), неизвестные поля → 422, а не «тихо проигнорировать» |
| Утечка PII в логи | `redact` + правило «`Json`-поля с адресами и контактами не логируются целиком» |
| SSRF | сервер не ходит по URL из пользовательского ввода; vision получает файл из своего S3 |
| Секреты в репозитории | `.env` в `.gitignore`, секреты только из окружения, ротация ключей при утечке |
| Слабые заголовки | `helmet` (HSTS, `X-Content-Type-Options`, frame-ancestors), `trust proxy` только от своего прокси |
| CORS | явный список origin + `credentials: true`; `*` запрещён вместе с credentials |
| Уязвимые зависимости | `npm audit` в CI, lockfile, точные версии; обновление пакетов — отдельной задачей |
| Тайминг-атака на логин | `argon2.verify` вызывается даже для несуществующего email (с фейковым хешем) |

### 18.5. 152-ФЗ и персональные данные

- Все данные — на серверах в РФ: БД, S3, Redis, логи, AI-шлюз (российский хостинг — причина выбора).
- Минимизация: нет паспортных данных, номеров карт, полных реквизитов получателя выплат.
- Удаление аккаунта: `Account.status = DELETED`, `Profile` обезличивается, email заменяется хешем,
  история заказов остаётся в обезличенном виде (бухгалтерия и споры).
- Сроки хранения: сессии — до истечения; `VerificationToken` — 24 часа после использования;
  логи — 90 дней; `Notification` — 1 год; `OutboxEvent`/`ProcessedEvent` — 30 дней.
- В письмах передаётся только то, что нужно для конкретного события (номер заказа, сумма, ссылка).
- `SEARCH_QUERY`-файлы удаляются по TTL (`media-cleanup`), а не «когда-нибудь».

### 18.6. Наблюдаемость

Эндпоинты:

| Путь | Что проверяет |
|---|---|
| `GET /api/health/live` | процесс жив (без обращения к зависимостям) |
| `GET /api/health/ready` | БД, Redis, S3 доступны; лаг outbox не больше порога |
| `GET /api/metrics` | Prometheus-формат (`prom-client`), закрыт от внешней сети |

Метрики, без которых инцидент не диагностируется:

- доля 5xx по эндпоинтам, p95 задержки;
- заказы по статусам, «старые» `PENDING_PAYMENT`;
- лаг очередей (`waiting` + `delayed`) и число `FAILED` задач;
- лаг outbox (`now - min(occurredAt)` для `publishedAt IS NULL`);
- неудачные выплаты, число `payoutHold`;
- задержка индексации поиска (товары без свежего `sourceHash`);
- ошибки AI-шлюза и доля деградации до FTS.

Алерты: `payout.failed` → сразу; сделка истекает через 3 дня; лаг `embedding-*` > 1 ч;
5xx > 1% за 5 минут; недоступность БД/Redis; лаг outbox > 60 с; число `FAILED` в `domain-events` > 0.

Каждый инцидент заканчивается строкой в runbook: что смотреть, что делать, кого звать.
Метрики без runbook — это графики, а не эксплуатация.

## 19. Деплой и эксплуатация

### 19.1. Окружения

| Окружение | Инфраструктура | Особенности |
|---|---|---|
| `development` | docker-compose на локальной машине | `PAYMENT_PROVIDER=fake`, ускоренные таймеры, `pino-pretty` |
| `test` | Testcontainers | миграции применяются программно, AI/платежи — фейки |
| `production` | серверы в РФ, docker или systemd | `fake` запрещён, TLS, бэкапы, PgBouncer при масштабировании |

`docker-compose.yml` для dev: `pgvector/pgvector:pg18`, `redis:7.4-alpine`, `minio/minio`,
`axllent/mailpit` (SMTP для писем). Версии образов фиксируются, `latest` не используется.

### 19.2. Топология прода (старт)

```
            ┌─────────── Nginx (TLS, gzip, rate limit на границе) ───────────┐
            │                                                                 │
     ┌──────┴──────┐                                                  ┌───────┴──────┐
     │  api #1     │                                                  │  api #2      │
     │  node dist  │                                                  │  (опц.)      │
     └──────┬──────┘                                                  └───────┬──────┘
            │                                                                 │
     ┌──────┴──────┐     ┌────────────┐     ┌────────────┐     ┌──────────────┴─┐
     │ PostgreSQL  │     │   Redis    │     │  S3/MinIO  │     │ worker          │
     │ 18 + vector │     │   7.4      │     │            │     │ node dist/worker│
     └─────────────┘     └────────────┘     └────────────┘     └────────────────┘
```

- API и воркеры — из одного образа, разные команды (`dist/main.js` / `dist/worker.js`).
- Воркер запускается отдельным процессом на этапе 21: vision и эмбеддинги не должны конкурировать
  с HTTP за event loop.
- Пул соединений: `connection_limit=10` на инстанс; при двух и более API — PgBouncer и
  `?pgbouncer=true` в `DATABASE_URL` (Prisma отключает prepared statements, иначе ошибки
  «prepared statement already exists»).
- Nginx: `client_max_body_size 1m` (файлы идут напрямую в S3), `proxy_read_timeout 60s`,
  `X-Request-Id` пробрасывается.

### 19.3. Релиз

```
1. CI: npm ci → prisma generate → tsc → lint → depcruise → vitest → docker build
2. Деплой: prisma migrate deploy (отдельный job, один раз)
3. Перезапуск API (rolling), затем воркеров
4. Smoke: /api/health/ready, один заказ на fake-провайдере в staging
5. Откат: предыдущий образ; миграции — только вперёд (rollback-миграций нет)
```

Правила: миграции совместимы с предыдущей версией кода (expand/contract), `DROP COLUMN` — отдельным
релизом позже; `prisma migrate deploy` не в `CMD`.

### 19.4. Чек-лист переноса в РФ

| Пункт | Проверка |
|---|---|
| Права на `CREATE EXTENSION vector` | выполняет владелец БД; на managed PG уточнить у провайдера |
| SMTP + DKIM | письма не попадают в спам, домен подтверждён |
| TLS | сертификат, автопродление, HSTS |
| Секреты | не в git, не в образе, доступ через env/секрет-хранилище |
| Бэкапы | `pg_dump` + WAL, репликация бакета, учебное восстановление |
| Часовой пояс | сервер в UTC, отображение — на фронте |
| Логи | хранятся в РФ, срок 90 дней |
| Мониторинг | алерты приходят на живой канал (тестовый алерт) |

### 19.5. Бэкапы

- PostgreSQL: ежедневный `pg_dump` + непрерывная архивация WAL, хранение 14 дней.
- S3/MinIO: репликация бакета в холодное хранилище раз в сутки.
- Redis не бэкапится: всё восстановимо из БД и повторной постановки задач.
- Раз в квартал — учебное восстановление на отдельной машине с замером времени.
  Бэкап без проверки восстановления бэкапом не считается.

## 20. Тестирование

### 20.1. Уровни и инструменты

Уровни и конфиги описаны в §7.2. Здесь — обязательный минимум покрытия.

| Уровень | Инструмент | Где живёт |
|---|---|---|
| Unit | Vitest (+ SWC для декораторов) | `*.spec.ts` рядом с кодом |
| Integration | Vitest + Testcontainers | `test/**/*.int-spec.ts` |
| Contract | Vitest + записанные ответы провайдера | `payments/infrastructure/adapters/*.contract-spec.ts` |
| E2E | Vitest + Supertest (приложение целиком, `FakePaymentProvider`) | `test/e2e/*.e2e-spec.ts` |
| Нагрузка | k6 | этап 21 |

### 20.2. Обязательные e2e-сценарии

1. Регистрация → вход → создание мастерской → товар с вариантами → публикация.
2. Загрузка фото: intent → `PUT` в S3 → confirm → миниатюры → `media.ready`.
3. Корзина: добавление, изменение количества, слияние с локальной, конфликт цены на checkout.
4. Checkout в одну мастерскую: резерв → заказ → оплата (fake) → `PAID` → трек → `SHIPPED` →
   подтверждение → `COMPLETED` → выплата.
5. Checkout в две мастерские: два заказа, два платежа, независимые таймеры.
6. **Самовывоз**: заказ без трек-номера доходит до `SHIPPED` и `COMPLETED`.
7. Гонка за последний экземпляр: два параллельных checkout, один получает `409`.
8. Просрочка оплаты: `payment-expiry` отменяет заказ и снимает резерв.
9. Просрочка отправки: `ship-deadline` возвращает деньги и отменяет заказ.
10. Автозавершение через 14 дней (сдвиг времени) с выплатой.
11. Отмена мастером после оплаты: возврат, `CANCELLED`, резерв снят.
12. Отзыв: до `COMPLETED` — отказ; после — успех; повторный — `409`; агрегат и проекции обновились.
13. Поиск: текст находит товар; «похожие» не содержат сам товар; скрытый товар исчезает из выдачи.
14. Идемпотентность: повторный checkout с тем же `Idempotency-Key` возвращает тот же результат;
    тот же ключ с другим телом → `409 IDEMPOTENCY_KEY_REUSED`.
15. **Доставка событий**: после `product.published` документ поиска обновился без прямого вызова
    `search` из теста (проверяется, что outbox → BullMQ → обработчик действительно работают).
16. **Изоляция**: попытка обратиться к чужому заказу/мастерской → 404/403, а не данные.

### 20.3. Что не покрываем и почему

- Unit-тесты на геттеры и DTO — стоимость без пользы (валидация покрывается e2e).
- Моки Prisma в интеграционных тестах — проверяется настоящий SQL, включая атомарный резерв.
- Вёрстка писем — вручную на этапе 11.
- Реальный ЮKassa и реальные выплаты — только спайки S3/S4 на этапе 8 и контрактные тесты
  на записанных ответах.

### 20.4. Нагрузочный профиль (этап 21)

k6, три сценария: каталог (список + карточка), поиск (текст + «похожие»), checkout (10% mix).
Цели для старта: p95 каталога < 300 мс, p95 поиска < 500 мс, 0 ошибок 5xx при 50 rps.
Результат фиксируется в репозитории (`test/load/report.md`) вместе с профилем железа — иначе
цифры бессмысленны.

## 21. Порядок разработки

После каждого этапа проект собирается (`npm run build`), проходит `npm run check` и запускается
локально. Этап не закрыт, пока не выполнены все пункты DoD.

| # | Этап | Содержание | DoD |
|---|---|---|---|
| 0 | Каркас, ESM, спайки | ESM-проект (`type: module`, Nest 12, `NodeNext`), Prisma 7 + `prisma.config.ts`, миграция с `vector` первым стейтментом, docker-compose (pg18+pgvector, redis, minio, mailpit), kernel (config, logger, errors, Result, Money), PrismaModule, BullMQ + OutboxDispatcher, ESLint 9 + dependency-cruiser, CI, `/health`. Спайки S1, S2, S5, S6, S8, S9, S10 | `npm run build` → `node dist/main.js`; `/api/health/ready` = 200; `npm test` — DI работает; лаг outbox виден в метриках; миграции создают 12 схем; известны размерность эмбеддингов и поведение Prisma с CHECK |
| 1 | identity + users | регистрация, вход, JWT + refresh с ротацией и хешем, CSRF, роли, профиль, адреса, argon2 | Регистрация, вход, обновление токена, редактирование профиля и адреса; e2e на повторное использование refresh → отзыв семьи |
| 2 | media | presigned upload, `file-type` + `sharp`, миниатюры, `media-cleanup` | Аватар загружается и отображается; файл с поддельным MIME отклоняется; лишние файлы удаляются |
| 3 | shops | мастерская, slug, контакты, статусы, `vacationUntil`, роль `SELLER` | Пользователь становится мастером, витрина по slug, товары в отпуске не продаются |
| 4 | catalog | категории, товары, варианты, остатки, резервы, публикация, листинг, SQL-ограничения | Мастер публикует товар с вариантами; резерв корректен при гонке; MTO-переключение при `reservedQty > 0` отклоняется БД |
| 5 | shipping | способы доставки, `isPickup`, `quote`, снимок в заказ | Checkout считает доставку по тарифу мастера; самовывоз доступен |
| 6 | cart | корзина в БД, слияние с localStorage, снимки, проверка цен | Корзина из нескольких мастерских; изменившаяся цена → `409 PRICE_CHANGED` |
| 7 | orders + заглушка оплаты | checkout (сага, идемпотентность, разбиение), статусы и история, таймеры, порт `PaymentProvider`, `FakePaymentProvider` (`auto`/`manual`), события | «Оформить заказ» сразу даёт оплаченный заказ; сквозной сценарий до выплаты проходит без ЮKassa |
| 8 | payments: реальный ЮKassa (отложено) | `YooKassaDealProvider`, `SellerPayoutDestination`, `payment-reconcile`, `payout-retry`, вебхуки | Реальные платежи в песочнице; сверка восстанавливает пропущенные события. **Не блокирует запуск** |
| 9 | reviews | отзыв после `COMPLETED`, фото, ответ мастера, `RatingAggregate`, проекции | Рейтинг на карточке и в мастерской; скрытие отзыва пересчитывает агрегат |
| 10 | search | `ProductSearchDoc`, подписи через vision, вектор, FTS, гибрид, «похожие», поиск по фото, backfill, HNSW по порогу | Поиск и «похожие» работают на реальных данных; скрытые товары не находятся; деградация до FTS видна флагом |
| 11 | уведомления + админка | шаблоны писем, `Notification`, `email-send`; админ-эндпоинты с `AdminAction` | Оператор разбирает спор и скрывает нарушение без SQL |
| 12 | hardening и прод | rate limit, метрики и алерты, бэкапы + восстановление, HTTPS, воркеры отдельным процессом, перенос в РФ, k6 | Прод запущен, алерты приходят, восстановление проверено, нагрузочный профиль пройден |

**Граница MVP:** этапы 0–7 плюс минимум из 9–11. Этап 8 (реальные деньги) в MVP не входит: до него
платформа работает на заглушке, и это осознанное решение, а не недоделка — финансовый контур
построен и протестирован целиком.

> **Фактический срез MVP** зафиксирован в `docs/architecture/MVP.md`: каталог, корзина, заказ,
> заглушка оплаты, профили, вход-заглушка, pgvector, фоновые эмбеддинги через AITunnel
> и персональные рекомендации. Отзывы, `media`, `shipping`, vision, Outbox/BullMQ и админка
> в MVP не входят. Этот раздел описывает целевую последовательность, а не текущий объём работ.

### 21.1. Почему такой порядок

- Этапы 1–3 — фундамент идентичности и владения: без них товар не связать с мастером.
- Этап 4 даёт **первую ценность** — витрину, которую можно показывать людям.
- Этапы 5–6 дешёвы и ничего не блокируют.
- Этап 7 — ключевой: механика заказа, таймеров и выплат отлаживается там, где ошибка ничего не стоит.
- Этап 8 сознательно отложен: возвращаемся, когда согласованы договор и юрсхема.
- Этапы 9–10 — надстройки, не меняющие ядро; можно менять местами.

## 22. Спайки и риски

### 22.1. Спайки

| # | Спайк | Как проверяем | Что решаем |
|---|---|---|---|
| S1 | Размерность эмбеддингов | `POST /embeddings` на тестовой строке, замерить `len` и цену за 1M токенов | фиксируем `vector(N)`, модель, бюджет индексации 50k товаров |
| S2 | Vision-описание фото | `POST /chat/completions` с `image_url` (base64) на 3 реальных фото | модель, промпт, стоимость подписи, качество |
| S3 | ЮKassa Сделки (этап 8) | песочница: сделка, платёж с `deal.id`, выплата, возврат | `fee_moment`, правила закрытия сделки, максимальный срок |
| S4 | Выплаты (этап 8) | тестовая выплата: типы получателей, способы (карта/СБП), лимиты | модель онбординга, поля `SellerPayoutDestination` |
| S5 | Drift Prisma с ручными ограничениями | создать CHECK и частичный индекс, изменить несвязанное поле, посмотреть миграцию | способ применения ручного SQL |
| S6 | Prisma 7 + ESM | `prisma generate` с `moduleFormat="esm"` и `importFileExtension="js"`, импорт из `client.js`, `tsc` + `node dist/main.js` | версия Prisma, набор опций генератора, структура импортов |
| S7 | HNSW и pgvector 0.8 | индекс на 50k синтетических векторов 1536; проверить iterative scan при фильтрах | `maintenance_work_mem`, время сборки, нужен ли индекс, `ef_search` |
| S8 | Nest 12 + ESM + DI | `nest start --watch`, `tsc` сборка, unit-тест с внедрением зависимости; проверить TS 6 `emitDecoratorMetadata` | подтверждение сборки/тестов; при проблемах — фиксация TS 5.9 |
| S9 | Валидация zod в Nest 12 | `ValidationPipe` со Standard Schema (zod-схема) на тестовом DTO | zod как единственный источник или откат на `class-validator` |
| S10 | Managed PostgreSQL в РФ | права на `CREATE EXTENSION vector`, версия расширения, `shared_preload_libraries` | где размещаемся, нужна ли своя сборка образа |

S3/S4 не блокируют старт: до этапа 8 оплата — заглушка. Блокирующие для этапа 0: S1, S2, S5, S6, S8, S9, S10.

### 22.2. Риски

| # | Риск | Вероятность / влияние | Мера |
|---|---|---|---|
| R1 | ЮKassa не согласует Безопасную сделку | средняя / **снято на MVP** | MVP на заглушке; fallback — «платёж на счёт платформы + выплаты», меняется только адаптер |
| R2 | Vision-описания дороже ожидаемого | средняя / среднее | описывать первые 3 фото, кэш по хэшу файла, переиспользовать `caption` между вариантами |
| R3 | Срок жизни сделки меньше срока изготовления | средняя / высокое | `leadTimeDays ≤ 60`, `deal-expiry-guard`, эскалация админу |
| R4 | 54-ФЗ и агентская схема чеков | высокая / высокое | вопрос менеджеру ЮKassa до этапа 8; в MVP — фискализация силами провайдера, если доступна |
| R5 | Вебхуки недоступны из локальной сети | высокая / низкое | опрос `payment-reconcile` как основной механизм, вебхуки — этап 21 |
| R6 | Windows (dev) ≠ Linux (prod) | средняя / среднее | docker-compose, CI на Linux, `bookworm-slim`, prebuilt `sharp`/`@node-rs/argon2` |
| R7 | Лимиты и недоступность AI-шлюза | средняя / среднее | очередь с backoff, деградация до FTS, зеркало в конфиге, порт провайдера |
| R8 | Низкий recall HNSW при жёстких фильтрах | средняя / низкое | точный поиск до 10k, iterative scan (0.8), `ef_search` на реальных данных |
| R9 | Разрастание Redis | высокая / низкое | `removeOnComplete` с лимитами, `prefix`, мониторинг памяти |
| R10 | Модель статусов разъедется между `orders` и `payments` | средняя / высокое | таблица переходов в одном месте, события как факты, интеграционные тесты на переход |
| R11 | Заглушка окажется в проде | низкая / катастрофическое | отказ старта, баннер тестового режима, фильтр `provider <> 'fake'` в отчётах |
| R12 | ESM-экосистема: ESM-only пакеты, CJS-интероп | средняя / среднее | §5.4 (default imports), спайк S8, запрет `createRequire` вне `scripts/` |
| R13 | `TypeScript 6` меняет поведение декораторов | средняя / высокое | спайк S8; при проблемах фиксируется `typescript@5.9.x`, Nest 12 не требует 6 |
| R14 | Prisma + PgBouncer: prepared statements | средняя / среднее | `?pgbouncer=true`, тест на двух инстансах API |
| R15 | Outbox-таблица растёт и тормозит диспетчер | средняя / низкое | `retention-cleanup` 30 дней, индекс `(publishedAt, occurredAt)`, метрика лага |
| R16 | Аккаунт-лок при брутфорсе как DoS | средняя / низкое | блокировка по IP и по email раздельно, `lockedUntil` с TTL, алерт на всплеск |

## 23. Открытые вопросы

В скобках — этап, на котором ответ нужен обязательно. Без ответа работаем по допущениям (§23.7).

### 23.1. Блокируют этап 0 (модель данных и спайки)

1. **Юридический статус мастеров.** Самозанятые, ИП или юрлица? Кто получатель выплат в ЮKassa —
   каждый мастер или платформа от их имени? (этап 0, S3/S4)
2. **Модели AI.** Предпочтения по провайдерам (цена/качество) и месячный бюджет на индексацию
   и на поиск по фото. (этап 0, S1/S2)
3. **54-ФЗ.** Кто формирует чек покупателю — платформа или мастер? Нужен ли отдельный чек на
   комиссию? Есть ли онлайн-касса? (этап 0: влияет на схему платежей)

### 23.2. До этапа 4 (каталог)

4. **Атрибуты вариантов.** Свободные пары «название-значение» (предлагается) или фиксированные
   оси «Цвет»/«Размер»? Нужен ли фильтр по конкретным атрибутам — это отдельная таблица значений.
5. **Лимиты.** Вариантов на товар (предлагается 50), фото на товар (10), размер файла (10 МБ),
   единиц одного варианта в заказе (10).
6. **`leadTimeDays ≤ 60`** — подтверждается исходя из срока жизни сделки? Если мастера делают
   вещи по 3–6 месяцев, схему придётся менять (предзаказ вне Безопасной сделки).

### 23.3. До этапа 7 (заказы)

7. **Срок оплаты** — 30 минут? Для дорогих изделий иногда нужно больше.
8. **Просрочка отправки** — полный автовозврат без продления? Нужна ли мастеру одна возможность
   продлить дедлайн с согласия покупателя?
9. **Отмена покупателем после оплаты** — только до отправки (сейчас так) или и после?
10. **Самовывоз** — подтверждается как полноценный способ получения с первого дня (решение №31)?
    Нужна ли бесплатная доставка от суммы (в схеме заложена)?

### 23.4. До этапа 9 (отзывы)

11. **Окно для отзыва** — 90 дней после `COMPLETED`?
12. **Рейтинг мастерской** — по всем товарным отзывам или отдельно по «сервису»?
13. **Ответ мастера** — один на отзыв (`@unique`) — достаточно?

### 23.5. До этапа 10 (поиск)

14. **Поиск по фото в MVP** — сразу или после запуска? Самая дорогая операция на запрос.
15. **Язык поиска** — только русский или нужно понимать английские запросы? Влияет на промпт
    описания и конфигурацию FTS.
16. **«Похожие изделия»** — все товары, кроме самого, или только этого мастера? Сейчас — все.

### 23.6. До этапа 11 (операционка)

17. **SMTP** — Unisender, Mail.ru, Яндекс или свой сервер? Нужен ли DKIM-домен?
18. **Споры** — кто разбирает `payoutHold`, какой SLA ответа покупателю, есть ли регламент
    частичного возврата?
19. **Админка** — отдельное SPA, встроенные страницы или на старте API + скрипты?
20. **Домен и DNS** — один сайт (`example.ru` + `api.example.ru`) или раздельные домены?
    От этого зависит cookie-политика (решение №32).

### 23.7. Допущения по умолчанию

Если ответа нет, работаем так (и фиксируем в ADR):

- комиссия удерживается в момент оплаты, при возврате возвращается пропорционально оплаченному;
- срок оплаты 30 минут, автовозврат при просрочке отправки — полный и без продления;
- `leadTimeDays ≤ 60`, вариантов до 50, фото до 10, единиц в заказе до 10;
- отзыв доступен 90 дней, ответ мастера — один;
- поиск по фото — после MVP;
- рейтинг мастерской — агрегат по товарным отзывам;
- фронт и API — на одном сайте.

## 24. Приложения

### 24.1. Переменные окружения

| Переменная | Назначение |
|---|---|
| `NODE_ENV`, `PORT`, `API_PREFIX` | окружение, порт, префикс (`api`) |
| `APP_PUBLIC_URL` | публичный URL API (ссылки в письмах, returnUrl) |
| `DATABASE_URL` | `postgresql://…?schema=public&connection_limit=10`; с PgBouncer — `&pgbouncer=true` |
| `DATABASE_SHADOW_URL` | только если Prisma не может создать shadow-базу сама |
| `REDIS_URL`, `QUEUE_PREFIX` | BullMQ, throttler-хранилище |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_PUBLIC_URL` | хранилище файлов |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `JWT_ACCESS_TTL`, `JWT_REFRESH_TTL` | токены |
| `COOKIE_DOMAIN`, `COOKIE_SECURE`, `CORS_ORIGINS` | cookie и CORS (список через запятую) |
| `PAYMENT_PROVIDER` | `fake` \| `yookassa`; `fake` при `production` → отказ старта |
| `PAYMENT_FAKE_MODE` | `auto` \| `manual` |
| `YOOKASSA_SHOP_ID`, `YOOKASSA_SECRET_KEY`, `YOOKASSA_RETURN_URL`, `YOOKASSA_WEBHOOK_IPS` | провайдер |
| `AI_BASE_URL`, `AI_API_KEY`, `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS`, `VISION_MODEL`, `VISION_PROMPT_VERSION` | AI-шлюз |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | почта |
| `COMMISSION_RATE_BPS` | начальное значение `PlatformSetting` (1000 = 10%) |
| `LOG_LEVEL`, `METRICS_ENABLED` | логи и метрики |

Секреты никогда не попадают в клиентский бандл: на фронт уходят только `APP_PUBLIC_URL`
и признак тестового режима оплаты.

### 24.2. Реестр ADR

| ADR | Тема |
|---|---|
| 0001 | Модульный монолит с изоляцией доменов, отказ от микросервисов на старте |
| 0002 | Строковые id вместо внешних ключей между доменами |
| 0003 | Репозиторий как abstract class, Prisma только в `infrastructure` |
| 0004 | Безопасная сделка как модель денег |
| 0005 | Порт `PaymentProvider` в `orders`, адаптер в `payments` |
| 0006 | Одно векторное пространство: текст + описание фото |
| 0007 | Варианты обязательны, цена и остаток на варианте |
| 0008 | `RatingAggregate` — источник истины, остальное проекции |
| 0009 | Атомарный резерв условным UPDATE вместо блокировок |
| 0010 | Ручные SQL-ограничения и порядок их применения |
| 0011 | **ESM вместо CommonJS** (Nest 12, `NodeNext`, Prisma `moduleFormat="esm"`) |
| 0012 | **Outbox + BullMQ** вместо in-process публикации доменных событий |
| 0013 | **bps вместо Decimal** для ставок |
| 0014 | **Самовывоз — полноценный способ получения** (`isPickupSnapshot`) |
| 0015 | **Vitest + SWC** вместо Jest |
| 0016 | **zod как единственный источник валидации** |
| 0017 | **AI за портами** `EmbeddingProvider`/`VisionProvider`, нейтральные env |

### 24.3. Глоссарий

- **Вариант** — конкретная продаваемая комбинация (цвет/размер) со своей ценой и остатком.
- **Резерв** — временная блокировка остатка на время оплаты.
- **Сделка** — объект ЮKassa, на котором деньги держатся до подтверждения получения.
- **Выплата** — перевод мастеру его части после подтверждения.
- **Проекция** — таблица, которую модуль строит из событий другого модуля (рейтинг, поисковый
  документ, `payoutStatus`).
- **Порт** — abstract class в домене, описывающий внешнюю зависимость.
- **Outbox** — таблица событий, записываемых в транзакции данных; источник истины для доставки.
- **bps** — базисный пункт, 1/100 процента: 1000 bps = 10.00%.
- **ESM** — нативные ES-модули Node (`import`/`export`, `"type": "module"`).

### 24.4. История изменений

**3.0 (текущая) относительно 2.1**

| # | Изменение | Раздел |
|---|---|---|
| 1 | CommonJS → ESM, Nest 11 → 12, Node 24, TS 6 | §4 |
| 2 | Правила импортов, отказ от path-алиасов, запрет `tsx`/esbuild для DI | §5 |
| 3 | Prisma 7: `moduleFormat="esm"`, `prisma.config.ts`, импорт из `client.js`, extension первым стейтментом | §6, §17.1 |
| 4 | Jest → Vitest + unplugin-swc | §7.1 |
| 5 | Docker `bookworm-slim`, миграции отдельным шагом | §7.3, §19.3 |
| 6 | Outbox + BullMQ как единственный транспорт межмодульных событий | §9.1 |
| 7 | `commissionRateBps` вместо `Decimal`, `Money` без float | §9.3, §16.9, §17.5 |
| 8 | `IdempotencyRecord` как единственный механизм | §9.4, §16.9 |
| 9 | `isPickupSnapshot` + CHECK, самовывоз как решение №31 | §12.2, §16.9, §17.5 |
| 10 | `ProductVariant_mto_no_reserve_chk` — правило безлимита в БД | §17.3 |
| 11 | `dedupeKey` вместо уникального индекса с nullable `mediaId` | §16.12 |
| 12 | Порты `EmbeddingProvider`/`VisionProvider`, env `AI_*` | §15.4, §24.1 |
| 13 | Обвязка: helmet, throttler+Redis, prom-client, terminus, nestjs-cls, `@nestjs/bullmq`, `file-type`, `@node-rs/argon2` | §4.1, §10, §18 |
| 14 | Запрет `db push`, правила применения миграций | §6.5, §17.8 |
| 15 | Деплой-раздел: топология, релиз, PgBouncer, чек-лист переноса | §19 |
| 16 | Тесты: обязательные сценарии самовывоза, доставки событий, изоляции | §20.2 |

**Что осталось без изменений:** модульный монолит и границы доменов, строковые id между доменами,
репозитории как abstract class, атомарный резерв, Безопасная сделка как модель денег, заглушка
оплаты с запретом в проде, `RatingAggregate` как источник истины, проекции с `version`,
порядок этапов 1–12.

**Как перейти с 2.1:** документ 3.0 заменяет 2.1 целиком. Код ещё не написан, поэтому миграции
«поверх» не требуется — этап 0 сразу начинается с ESM-каркаса. Если какая-то часть 2.1 уже
реализована в CJS, порядок такой: (1) `type: module` + `NodeNext` + `.js`-расширения, (2) Prisma
перегенерировать с `moduleFormat="esm"`, (3) заменить Jest на Vitest, (4) ввести outbox, (5) правки
схемы (`bps`, `isPickupSnapshot`, `idempotencyRecordId`).

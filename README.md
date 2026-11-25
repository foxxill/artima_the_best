# Art Shop — маркетплейс handmade-товаров (MVP)

Монорепозиторий на npm workspaces:

| Пакет | Что это |
|---|---|
| `apps/api` | backend: NestJS 12, Prisma 7, ESM, PostgreSQL 18 + pgvector |
| `apps/web` | frontend: Vite + React 19 + TypeScript |

Документация:

- `docs/ARCHITECTURE-MVP.md` — объём MVP, схема данных, этапы 0–7 и их DoD;
- `docs/ARCHITECTURE-ESM.md` — целевая архитектура (baseline 3.0);
- `docs/stage0.md`, `docs/stage1.md`, `docs/stage2.md` — отчёты по закрытым этапам.

**Пути в документации указаны относительно `apps/api`** (`src/`, `prisma/`, `test/`), потому что она
писалась до переноса в монорепозиторий.

## Требования

- Node.js `>=22.12 <25` (проверено на 22.16.0), npm 11+;
- Docker с Postgres 18 + pgvector на порту `5433` (контейнер `art_shop_pg`).

## Первый запуск

```powershell
docker start art_shop_pg
npm install
Copy-Item apps/api/.env.example apps/api/.env    # затем вписать секреты
npm run api:build                                # prisma generate + tsc
npm run migrate:deploy
npm run seed:categories
npm run dev                                      # API: http://localhost:3000/api/health
```

`apps/api/.env` — единственное место секретов (`DATABASE_URL`, `AUTH_DEV_JWT_SECRET`, ключи AI).
В git он не попадает, в репозитории лежит только `apps/api/.env.example`.

## Команды (из корня)

| Команда | Что делает |
|---|---|
| `npm run dev` | запуск API в watch-режиме |
| `npm run api:build` / `npm run api:start` | прод-сборка и запуск собранного API |
| `npm run check` | lint + depcruise + `tsc` + unit + e2e/integration (нужна БД) |
| `npm run check:all` | `check` для API и web |
| `npm run lint`, `npm run typecheck` | только статические проверки |
| `npm run migrate:dev` / `npm run migrate:deploy` | миграции Prisma |
| `npm run seed:categories` | идемпотентный справочник категорий |
| `npm run smoke:stage1` / `npm run smoke:stage2` | ручные smoke-проверки на запущенном API |
| `npm run web:dev` / `npm run web:build` / `npm run web:check` | фронтенд |

e2e и интеграционные тесты используют отдельную базу `art_shop_test`: она создаётся и мигрирует
автоматически в `globalSetup` (`TEST_DATABASE_URL` переопределяет адрес).

## Авторизация и cookie

MVP работает с `AUTH_MODE=dev`: вход по email без пароля, JWT в `httpOnly` cookie `access_token`
(`SameSite=Lax`, 7 дней). В dev фронтенд проксирует `/api` на `http://localhost:3000`, поэтому
cookie остаётся same-origin и CORS не нужен. В проде фронт и API должны жить на одном сайте
(`/api` за реверс-прокси), иначе браузер не отправит cookie.

## Разработка

Правила кода (`apps/api`): ESM с `.js` в относительных импортах, деньги только в копейках с
суффиксом `Minor`, репозитории — abstract class, Prisma — только в `infrastructure`.
`npm run check` должен быть зелёным до коммита.

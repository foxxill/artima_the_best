# ARTIMA — проверенные факты репозитория

Справочник — компактная карта стабильных технических фактов, а не снимок конкретного коммита. При расхождении приоритет у текущего кода, package scripts, Prisma и CI. Не используй этот файл как источник текущего статуса этапов: для этого есть `docs/STATUS.md`.

## Структура и стек
- Монорепозиторий npm workspaces; Node `.nvmrc` = 24, engines `>=22.12 <25`.
- API: `apps/api`, NestJS 12, ESM, Prisma 7 + `@prisma/adapter-pg`, PostgreSQL 18 + pgvector, TypeScript, Vitest, ESLint, dependency-cruiser, Zod.
- API-модуль: `apps/api/src/modules/<name>/{domain,application,infrastructure,presentation}` + публичный `index.ts` и module-файл.
- Общая инфраструктура API: `apps/api/src/shared/{database,kernel,storage}`; сгенерированный Prisma Client — `apps/api/src/generated/prisma` (не редактировать и не коммитить).
- Prisma: `apps/api/prisma/schema/*.prisma`, миграции — `apps/api/prisma/migrations/*`.
- Web: `apps/web`, React 19, Vite 8, Tailwind 4, TanStack Query, React Router, react-hook-form/Zod, Vitest + Testing Library.
- Web-структура: `apps/web/src/{api,app,features,ui,lib,test}`.

## Модули API
`cart`, `catalog`, `community`, `editorial`, `health`, `identity`, `media`, `notifications`, `orders`, `payments`, `platform`, `reviews`, `search`, `shops`, `users`.
- `payments` использует fake-провайдер; реальный платёжный адаптер не считать реализованным.
- Отдельного модуля `analytics` нет; аналитика магазина отложена.

## Основные команды из корня
| Команда | Назначение |
|---|---|
| `npm run dev` | API watch + Vite |
| `npm run api:check` | lint, depcruise, typecheck, unit и e2e/integration |
| `npm run web:check` | ESLint, TypeScript, Vitest |
| `npm run check:all` | API + web checks |
| `npm run api:test` | API unit + e2e/integration |
| `npm run test:unit -w art-shop-backend -- <путь>` | точечный API unit |
| `npm run test:e2e -w art-shop-backend -- <файл>` | точечный API e2e/integration сценарий |
| `npm run api:build` / `npm run web:build` | сборки |
| `npm run prisma:validate` / `npm run prisma:generate` | Prisma validate/generate |
| `npm run migrate:dev -- --create-only` | создать миграцию без автоматического применения |

Перед использованием команды проверь актуальные scripts корневого и пакетного `package.json`.

## Тесты и окружение
- API unit: `apps/api/src/**/*.spec.ts`.
- API e2e/integration: `apps/api/test/{e2e,integration}/`; запускаются e2e-конфигурацией Vitest.
- Web: `apps/web/src/**/*.test.{ts,tsx}`.
- API e2e использует Postgres на :5433 и БД `art_shop_test`; `test/env.ts` принудительно выбирает `TEST_DATABASE_URL` или локальный test URL.
- Никогда не направлять `TEST_DATABASE_URL` на dev-базу `art_shop`; два API e2e/integration прогона одновременно не запускать.
- В тестах внешние запросы запрещены. Существующие адаптеры: `FakeEmbeddingProvider`, `InMemoryObjectStorage`, `FakePaymentProvider`, файловый mail transport.

## CI
Workflow: `.github/workflows/ci.yml`. Перед утверждениями о шагах CI проверяй сам workflow. Он включает установку зависимостей, Prisma validate, API/web checks и сборки; API checks требуют PostgreSQL/pgvector.

## Архитектурные ограничения
- Чужие API-модули импортировать только через их публичный `index.ts`.
- Доменные слои не зависят от Nest/Prisma; Prisma Client используется только в infrastructure/shared database.
- Границы модулей проверяются dependency-cruiser; дополнительные SQL-инварианты могут проверяться тестами.
- Деньги хранятся целыми копейками (`*Minor`); не использовать float/Decimal для денежных значений.

## Известные функциональные оговорки
- Оплата пока fake; реальный платёж, возвраты/выплаты и леджер не считать реализованными без проверки кода и статуса.
- Наличие функций в продуктовой карте не означает, что они реализованы.
- Актуальное состояние функций, закрытые этапы и следующий шаг — только `docs/STATUS.md` и журнал активного плана.

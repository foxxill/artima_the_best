# ARTIMA — ядро правил (загружается всегда)

Проект: маркетплейс artima, npm workspaces `apps/api` (`art-shop-backend`) и `apps/web` (`art-shop-web`).
Стек: NestJS 12.6 · Prisma 7.10.1 (`@prisma/adapter-pg`) · PostgreSQL 18 + pgvector · TypeScript 6.0.3 · Vitest 5 · dependency-cruiser 18 · ESM | React 19.3 · Vite 8 · Tailwind 4 · TanStack Query 5 · react-router 8.
Node `>=22.12 <25` (`.nvmrc` = 24). Деньги — целые копейки (`*Minor`), `Decimal`/float запрещены.

## Жёсткие правила кода
- Модуль API: `apps/api/src/modules/<name>/{domain,application,infrastructure,presentation}` + `index.ts` (публичный контракт) + `<name>.module.ts`.
- Чужие модули — только через их `index.ts`. Внутренние слои другого модуля импортировать нельзя (`no-cross-module-internals`).
- Prisma Client — только из `src/generated/prisma`, только в `infrastructure/` и `shared/database/`; `@prisma/client` не импортировать.
- `domain/` без Nest и Prisma; `application/` не импортирует `shared/database`.
- `process.env` — только `shared/kernel/config/index.ts` и `prisma.config.ts`.
- ESM: относительные импорты только с `.js`.
- Не включать `@typescript-eslint/consistent-type-imports` — ломает `design:paramtypes` в DI Nest.
- Бизнес-правила не в контроллерах; код не читает и не пишет чужие схемы БД.
- Миграции: `npm run migrate:dev -- --create-only`, правка только своей новой миграции; `prisma db push` запрещён; CHECK/partial/expression-индексы обязательны для денег, остатков, статусов.
- Checkout идемпотентен (`Idempotency-Key`); оплата — только `FakePaymentProvider` (реальный провайдер — по явному согласованию).
- Новые зависимости — только по явному согласию; внешние сервисы — через порт + fake/dev-реализацию.
- Документы в `docs/history/**` не переписываются.

Полные правила: `CONTRIBUTING.md`. Факты репозитория: `.cline/skills/artima-development/references/artima-repo-facts.md`.
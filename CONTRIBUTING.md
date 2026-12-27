# Contributing

## Структура

- `apps/api` — NestJS 12 + Prisma 7, ESM;
- `apps/web` — Vite 8 + React 19 + Tailwind 4;
- `docs` — архитектура, API, эксплуатация, отчёты этапов.

## Правила API

1. ESM: относительные импорты только с `.js`.
2. Деньги — целые копейки, суффикс `Minor`; `Decimal` и float для денег запрещены.
3. Репозитории — `abstract class` в `domain`, Prisma — только в `infrastructure`.
4. Prisma Client импортируется только из `src/generated/prisma`; `@prisma/client` запрещён.
5. `domain/` не зависит от Nest/Prisma; `application/` не импортирует `shared/database`.
6. Публичный API модуля — только через `index.ts`; чужие модули не импортируют
   `domain|application|infrastructure|presentation` напрямую (depcruise).
7. **Граница модуля.** Код не читает и не пишет чужие схемы. Общение — только через
   публичный `index.ts` модуля. `media` владеет `MediaUsage`, `catalog` — `Product/ProductImage`,
   `search` — своей проекцией `ProductSearchDoc`/`SearchCategory`/`UserProductSignal`.
   Владелец данных отдаёт снимок публичным портом (`SearchProjection.apply`, `syncProductMedia`),
   maintenance-воркеры живут в модуле-владельце. Кросс-модульные команды идемпотентны и не
   требуют общей транзакции. Runtime-SQL не должен содержать `"catalog".`, `"cart".`, `"orders".`
   вне модуля-владельца; `search-schema-isolation.spec.ts` это проверяет.
8. `process.env` — только в `shared/kernel/config` и `prisma.config.ts`.
9. Не включайте `@typescript-eslint/consistent-type-imports`: `import type` в конструкторе
   стирает `design:paramtypes` и ломает DI Nest.

## Миграции

- `npm run migrate:dev -- --create-only`, затем правка **своей** новой миграции;
- `prisma db push` запрещён: он сносит CHECK и частичные индексы;
- ручные CHECK/partial index/expression index обязательны для денег, остатков, статусов;
- после изменения схемы: `npm run prisma:generate`, `npm run prisma:validate`, `prisma migrate diff`;
- не редактируйте уже применённые миграции.

## Проверки перед коммитом

```powershell
npm run lint
npm run typecheck
npm run api:check
npm run web:check
npm run api:build
npm run web:build
npm run prisma:validate
```

`npm run check` требует запущенный Postgres на `5433`; e2e используют отдельную
`art_shop_test`. Не направляйте `TEST_DATABASE_URL` на dev-базу.

## Тесты

- новый домен/сервис — unit-тест рядом (`*.spec.ts`);
- SQL, транзакции, резервы, идемпотентность — integration/e2e;
- ошибки провайдера и гонки — обязательный тест, если код их обрабатывает;
- AI/S3/платежи в тестах — только фейки (`FakeEmbeddingProvider`,
  `InMemoryObjectStorage`, `FakePaymentProvider`).

## Коммиты

Формат: `type(scope): summary`, типы `feat`, `fix`, `docs`, `refactor`, `test`, `chore`.
Примеры: `fix(orders): reset stale idempotency records`, `docs(api): add media flow`.

Не коммитьте `.env`, секреты, `dist`, `node_modules`, временные `~$*`-файлы Office.

## Ревью

- [ ] `npm run check:all` зелёный;
- [ ] нет новых нарушений depcruise;
- [ ] миграция создана `--create-only` и проверена `migrate diff`;
- [ ] деньги/остатки/статусы защищены CHECK;
- [ ] ошибки не раскрывают внутренние детали;
- [ ] документация обновлена (`docs/API.md`, `docs/ARCHITECTURE.md`, README).
## AI-агент (Cline)

- постоянные правила: `.clinerules/` (`00-core`, `10-workflow`, `20-docs`, `30-tokens`);
- базовый скилл: `.cline/skills/artima-development/SKILL.md`, факты репозитория: `references/artima-repo-facts.md`;
- индекс документации — `docs/README.md`, текущее состояние — `docs/STATUS.md`, аудит документации — `docs/DOCUMENTATION_AUDIT.md`.
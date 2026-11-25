Этап 0 готов. Всё, что требовалось в DoD, проверено на живой БД и запущенном приложении.

## Что создано

```
package.json  tsconfig.json  tsconfig.build.json  nest-cli.json
eslint.config.js  .dependency-cruiser.cjs  vitest.config.ts  .gitignore
.env.example  prisma.config.ts
prisma/schema/base.prisma
prisma/migrations/20261124215801_init/migration.sql
scripts/spike-embeddings.mjs
test/setup.ts
src/main.ts  src/app.module.ts
src/shared/kernel/{config,money.ts,money.spec.ts,result.ts}
src/shared/kernel/errors/{domain-error.ts,domain-error.filter.ts}
src/shared/kernel/web/setup-app.ts
src/shared/database/{prisma.service.ts,prisma.module.ts}
src/modules/health/{health.module,health.controller,health.service,health.service.spec,index}.ts
```

## DoD этапа 0

| Требование | Результат |
|---|---|
| `node dist/main.js` поднимается | ✅ `Nest application successfully started`, `prisma connected` |
| `/api/health` = 200 | ✅ `{"status":"ok","uptimeSeconds":9}`; `/health` без префикса → 404 |
| `/api/health/ready` | ✅ `{"status":"ok","db":"ok"}` — реальный `SELECT 1` через адаптер |
| DI в тесте | ✅ 2 теста: сервис резолвит зависимость через конструктор; 12 тестов всего |
| Миграция создаёт 9 схем и `vector` | ✅ `cart, catalog, identity, orders, payments, platform, search, shops, users`; `vector 0.8.7`; `'[1,2,3]'::vector(3)` работает |
| `npm run check` | ✅ lint + depcruise (0 нарушений) + `tsc --noEmit` + 12 тестов |
| `npm run dev` | ✅ `nest start --watch`, 0 ошибок, health 200 |
| S1 | ⏳ нужен `AI_API_KEY` — `node scripts/spike-embeddings.mjs` печатает размерность и usage |

## Что спайки изменили в baseline

1. **`url` в `datasource` в Prisma 7 запрещён** (P1012). URL только в `prisma.config.ts`, клиенту нужен `@prisma/adapter-pg` + `pg`. `PrismaService` теперь принимает `connectionString` и создаёт `new PrismaPg({ connectionString })`. Это правка к §6.1/§6.3 baseline.
2. **`output` генератора считается от каталога схемы.** Из `prisma/schema/` нужен `../../src/generated/prisma`; в baseline указан `../src/...`, и клиент уезжает в `prisma/src`.
3. **`consistent-type-imports` в ESLint включать нельзя**: `import type` в конструкторе стирает `design:paramtypes`, и Nest не внедряет зависимость.
4. **S5 подтверждён**: ручные `CHECK` и частичный индекс Prisma не удаляет — после правки несвязанного поля миграция содержала только `ADD COLUMN`.

Все четыре записаны в `ARCHITECTURE-MVP.md` §12.1.

## Окружение

Node на машине **22.16.0**, а не 24.11 из baseline. Prisma 7 и Vitest 5 требуют `^22.12`, поэтому всё работает, но `@nestjs/schematics@12` объявляет `^22.22.3` и npm печатает `EBADENGINE` (на работу не влияет). До прода Node поднимается до 24 LTS — это зафиксировано в §12.1.

## Как пользоваться

```bash
docker start art_shop_pg          # Postgres 18 + pgvector, порт 5433
npm run dev                       # разработка
npm run build && npm start        # прод-сборка
npm run check                     # lint + depcruise + tsc + tests
```

Тестовую БД можно остановить: `docker stop art_shop_pg`.
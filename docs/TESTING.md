# Тестирование

## Уровни

| Уровень | Где | Что проверяет | Нужна БД |
|---|---|---|---|
| Unit | `apps/api/src/**/*.spec.ts` | домен, сервисы, DTO, конфиг | нет |
| E2E | `apps/api/test/e2e/*.e2e-spec.ts` | HTTP-сценарии на реальном приложении и SQL | да |
| Integration | `apps/api/test/integration/*.integration-spec.ts` | резервы, транзакции, векторы | да |
| Web | `apps/web/src/**/*.test.{ts,tsx}` | компоненты, API-клиент, деньги | нет |

## Команды

```powershell
npm run api:test                 # unit + e2e/integration
npm run api:check                # lint + depcruise + typecheck + всё API
npm run web:check                # eslint + tsc + vitest
npm run check:all                # и то, и другое
npm run api:build / web:build    # сборка
```

На этапе 12: **206 unit**, **95 e2e/integration**, **38 web** (на этапе 10 было
188 / 93 / 38). E2E-аккаунты регистрируются через `test/support/auth.ts`
(`registerUser`/`loginUser`), оплата в тестах — `PAYMENT_FAKE_MODE=auto`. Числа меняются при
добавлении тестов; ориентируйтесь на вывод команд.

## Тестовая БД

`test/env.ts` **принудительно** переопределяет `DATABASE_URL`:

```text
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ??
  postgresql://postgres:postgres@localhost:5433/art_shop_test?schema=public
```

- `search-schema-isolation.spec.ts` проверяет, что runtime-код `search` не содержит SQL к
  `"catalog".`, `"cart".`, `"orders".`;
- `art_shop_test` создаётся и мигрируется в `globalSetup`;
- перед прогоном `TRUNCATE` очищает заказы, платежи, корзины, idempotency и search-таблицы;
- **никогда** не указывайте `TEST_DATABASE_URL` на dev-базу `art_shop`;
- тесты идут `fileParallelism: false`, таймаут 30 с.

## Изоляция внешних сервисов

- AI: `test/env.ts` удаляет `AI_API_KEY`/`AI_BASE_URL`, ставит
  `EMBEDDING_WORKER_ENABLED=false`; используется `FakeEmbeddingProvider`
  (детерминированные нормализованные векторы, управляемые сбои);
- S3: `InMemoryObjectStorage`, реальный MinIO для тестов не нужен;
- оплата: `PAYMENT_FAKE_MODE=auto`, `PAYMENT_EXPIRY_WORKER_ENABLED=false`;
- maintenance-воркеры: `MEDIA_CLEANUP_WORKER_ENABLED=false`,
  `SEARCH_MAINTENANCE_WORKER_ENABLED=false`, `ORDER_MAINTENANCE_WORKER_ENABLED=false`;
- реальные внешние запросы в тестах запрещены.

## Что обязательно проверять перед демо

1. `npm run check:all` — зелёный.
2. `npm run api:build` и `npm run web:build`.
3. `npm run prisma:validate` и `prisma migrate status` (из `apps/api`).
4. Сквозной сценарий: `seed:demo` → вход → товар → публикация → поиск → корзина →
   checkout → заказ → повтор checkout с тем же `Idempotency-Key` → `manual`-оплата →
   отправка/получение.
5. `npm run embeddings:status` — нет неожиданных `FAILED`, векторов столько же,
   сколько опубликованных товаров.
6. `npm run smoke:stage1` и `npm run smoke:stage2` на запущенном API.

## Ограничения

- e2e используют одну базу и не изолированы по файлам — не запускайте два прогона
  одновременно;
- тесты не проверяют реальную семантику эмбеддингов AITunnel (только SQL и контракт);
- `smoke:stage1/2` — ручные скрипты, не часть `npm run check`;
- компонентные тесты web подменяют модули `src/api` через `vi.mock`, MSW не используется.
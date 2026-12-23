> **Исторический отчёт.** В Gate 0 `dev-login` заменён на `POST /api/auth/register` и
> `POST /api/auth/login` с argon2id; `AUTH_MODE` и `DEV_AUTH_FORBIDDEN_IN_PRODUCTION`
> удалены. Актуальное состояние — `stage9.md`.

Этап 1 готов. DoD проверен на живой БД: unit-тесты, e2e на `art_shop_test` и ручной прогон
через `scripts/smoke-stage1.mjs` на собранном приложении.

## Что создано

```
prisma/schema/{identity,users,shops}.prisma
prisma/migrations/20261124230420_identity_users_shops/migration.sql   # + CHECK из §9.2
scripts/smoke-stage1.mjs

src/shared/kernel/config/index.ts          # AUTH_*, COOKIE_*, CORS_ORIGINS, AppConfigModule, APP_CONFIG
src/shared/kernel/errors/{domain-error-body,unknown-exception.filter}.ts
src/shared/kernel/web/{http-types,request-id.middleware,zod-validation.pipe}.ts
src/shared/kernel/web/auth/{auth.constants,principal,auth.guard,roles.guard,roles.decorator,
                            current-principal.decorator}.ts
src/shared/database/prisma-errors.ts

src/modules/identity/{domain,application,infrastructure,presentation}/
src/modules/users/{domain,application,infrastructure,presentation}/
src/modules/shops/{domain,application,infrastructure,presentation}/

test/{env.ts,global-setup.ts,e2e/auth-shop.e2e-spec.ts}  vitest.e2e.config.ts  tsconfig.test.json
```

## DoD этапа 1

| Требование | Результат |
|---|---|
| Вход по email | ✅ `POST /api/auth/dev-login` возвращает `{ user, profile }`, email нормализуется, повторный вход не создаёт второй аккаунт |
| Cookie | ✅ `access_token`, `HttpOnly`, `SameSite=Lax`, `Max-Age` из `AUTH_ACCESS_TTL` |
| `GET /api/auth/me` | ✅ `{ userId, email, roles, status }` из БД |
| Создание мастерской | ✅ `POST /api/shops` выдаёт `SELLER`, перевыпускает cookie, повтор — `409 SHOP_ALREADY_EXISTS` |
| Витрина по slug | ✅ `GET /api/shops/:slug` без входа; скрытая или неактивная — `404 SHOP_NOT_FOUND` |
| `dev-login` не стартует в проде | ✅ `loadConfig` бросает `DEV_AUTH_FORBIDDEN_IN_PRODUCTION` (unit-тест) |
| `npm run check` | ✅ lint + depcruise (89 модулей, 0 нарушений) + `tsc` (src и test) + 55 unit + 14 e2e |
| Ручной прогон | ✅ 16 проверок в `scripts/smoke-stage1.mjs` на `node dist/main.js` |

## Решения, принятые при реализации

1. **Гарды в `shared/kernel/web/auth`, порт `AccessTokenVerifier`.** Baseline §11.2 кладёт guards
   в `kernel/web`. Если бы `AuthGuard` жил в `identity`, то `users` импортировал бы `identity`,
   а `identity` — `users` (создание профиля при входе): цикл модулей, который поймал бы depcruise.
   Теперь `identity` реализует порт и помечен `@Global()`, `users` зависит только от kernel.
2. **Nest 12 разворачивает список глобальных фильтров** (`filters.reverse()` в
   `RouterExceptionFilters.create`). При регистрации «доменный, потом catch-all» доменные ошибки
   уходили в `500`. Порядок исправлен, а catch-all дополнительно сам отдаёт `DomainError`,
   чтобы результат не зависел от порядка.
3. **Cookie перевыпускается при создании мастерской.** Роли `RolesGuard` читает из токена (MVP §5),
   поэтому после выдачи `SELLER` старый токен не подходит. `GET /api/auth/me` при этом всегда
   читает роли из БД.
4. **Статус аккаунта проверяется на каждом запросе.** `BLOCKED`/`DELETED` перестают работать
   сразу, а не через 7 дней.
5. **`PAYMENT_PROVIDER` сужен до `z.enum(['fake'])`** — как в MVP §10; значение `yookassa`
   вернётся вместе с настоящим адаптером.
6. **Путь профиля — `/api/profile`** (в документе не был задан). В `users` нет зависимости от
   `identity`, поэтому `ProfileController` использует kernel-гард.
7. **`tsc` проверяет и `test/`** — отдельный `tsconfig.test.json`; `npm run check` вызывает
   `npm run typecheck`.
8. **`GET /api/shops/me` доступен любому вошедшему** (уточнено после веб-среза): `404` означает
   «мастерской ещё нет», `403` больше не используется. Раньше роль `SELLER` в гарде заставляла
   каждого клиента дублировать проверку ролей, чтобы отличить отсутствие мастерской от запрета;
   `PATCH /api/shops/me` по-прежнему требует `SELLER`.

## Ограничения этапа

- Нет троттлинга `dev-login`: он появится вместе с настоящим входом.
- Нет CSRF — cookie ставится только `SameSite=Lax`, кросс-сайтовых запросов в MVP нет.
- e2e идут одной базой `art_shop_test`, созданной и мигрированной в `globalSetup`; каждый прогон
  использует уникальные email и slug и удаляет свои строки в `afterAll`.
- S1 (размерность эмбеддингов) по-прежнему ждёт `AI_API_KEY`; на этап 1 не влияет.

## Как пользоваться

```bash
docker start art_shop_pg     # Postgres 18 + pgvector, порт 5433
npm run dev                  # разработка
npm run check                # lint + depcruise + typecheck + unit + e2e
npm run test:unit            # без БД
npm run test:e2e             # отдельная база art_shop_test
npm run build && npm start   # прод-сборка
node scripts/smoke-stage1.mjs  # ручная проверка на запущенном приложении
```

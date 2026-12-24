# Демо v1 — этап 2 (Роли команды)

**Статус:** закрыт · **Дата:** 24.12.2026 · **Основа:** `docs/product/demo-v1-plan.md`, раздел
«Этап 2. Роли команды»; ADR `docs/decisions/0003-brand-approval-and-curation.md`.

## Цель

Несколько сотрудников с разными правами: `ADMIN` (всё и команда), `MODERATOR` (заявки
брендов, скрытие товаров, отзывы), `EDITOR` (подборки). Роли выдаются в админке, читаются
из БД и действуют без перевыпуска cookie.

## Что сделано

### Схема и миграция

- `identity.prisma`: в `Role` добавлены `MODERATOR` и `EDITOR`; модель `RoleChangeEvent`
  (`id`, `accountId`, `roles Role[]`, `actorUserId`, `createdAt`, индекс `accountId+createdAt`,
  FK на `Account` с `onDelete: Cascade`) и обратное поле в `Account`.
- Миграция `20261224100935_staff_roles`: только `ALTER TYPE … ADD VALUE`, `CREATE TABLE`,
  индекс и FK. `DROP`-ов и `INSERT`/`UPDATE` со новыми значениями enum нет — правило про
  enum-значения соблюдено.
- Применено к dev-БД (`migrate:deploy`), `prisma generate` и `prisma validate` зелёные;
  тестовая БД мигрирует в `global-setup`.

### API (`identity`)

- `account.entity.ts`: `ROLES` из 5 значений, `STAFF_ROLES`, `StaffRole`, `isStaffRole`.
- `identity-access-token-verifier.ts`: роли берутся из `account.roles` (БД), а не из токена —
  выдача и отзыв прав срабатывают сразу.
- `AccountRepository` / `PrismaAccountRepository`: `listStaff()` (только staff-роли,
  сортировка по email) и `setStaffRoles()` — одна транзакция: удаление лишних staff-ролей,
  `createMany skipDuplicates`, запись `RoleChangeEvent`; `BUYER`/`SELLER` не трогаются.
- `AuthService`: `listStaff()` и `setStaffRoles()` — `404 ACCOUNT_NOT_FOUND`,
  `409 CANNOT_REVOKE_OWN_ADMIN`.
- `AdminStaffController`: `GET /api/admin/staff` и `PUT /api/admin/staff`
  (`@UseGuards(AuthGuard, RolesGuard)`, `@Roles('ADMIN')`, zod-dto `staff.dto.ts`:
  email trim/lower → `z.email()`, роли `enum(STAFF_ROLES)` без дублей).
- `scripts/grant-role.mjs` + `npm run staff:grant`: выдача ролей по email, понятная ошибка и
  код выхода 1, если аккаунта нет.
- `test/global-setup.ts`: в `TRUNCATE` добавлена `identity"."RoleChangeEvent`.

### Web

- `api/types.ts`: `Role` из 5 значений, `StaffRole`, `StaffMember`.
- `features/profile/roles.ts`: «Модератор», «Редактор», `SELLER` → «Бренд»; `STAFF_ROLES`,
  `isStaff`.
- `app/RequireRole.tsx`: гость → `/login`, нет нужной роли → `/`.
- `api/admin.ts`: `listStaff`, `setStaffRoles`.
- `features/admin/AdminLayout.tsx`: каркас админки с вкладками по ролям (сейчас «Команда»
  для `ADMIN`) и `AdminIndex` для `/admin`.
- `features/admin/StaffPage.tsx`: список команды, форма назначения ролей по email,
  кнопка «Изменить» заполняет форму.
- Маршруты `/admin` и `/admin/staff` в `App.tsx` (`RequireAuth` + `RequireRole`);
  ссылка «Админка» в `AppLayout.tsx` только сотрудникам.

### Тесты

- `test/e2e/admin-staff.e2e-spec.ts` (4 теста): покупатель получает `403 ROLE_REQUIRED`;
  админ, назначенный через БД, проходит `RolesGuard` по тому же cookie и выдаёт модератора;
  модератор не управляет командой, снятие роли действует сразу и сохраняет `BUYER`,
  события пишутся с `actorUserId`; self-revoke → `409 CANNOT_REVOKE_OWN_ADMIN`,
  неизвестный email → `404 ACCOUNT_NOT_FOUND`, дубли ролей → `422 VALIDATION_ERROR`.
- `ProfilePage.test.tsx`: ожидание подписи роли `SELLER` изменено на «Бренд».

## Проверки

| Прогон | Файлов | Тестов |
|---|---|---|
| `api:check` — unit | 40 | 233 passed |
| `api:check` — e2e + integration | 18 | 125 passed |
| `web:check` — eslint, tsc, vitest | 22 | 66 passed |

`npm run api:build` и `npm run web:build` — код выхода 0.

## Замечания

- **Вкладки админки.** В `ADMIN_TABS` сейчас только «Команда»: «Бренды», «Отзывы» и
  «Подборки» появятся вместе со своими страницами (этапы 4, 7 и 9), иначе ссылки вели бы
  на несуществующие маршруты. `/admin` для роли без доступных вкладок показывает пояснение.
- **Команда миграции в PowerShell.** `npm run migrate:dev -w art-shop-backend -- --create-only
  --name staff_roles` не донёс `--` до npm: Prisma получила `migrate dev staff_roles` и
  зависла на приглашении. Сработало `npx prisma migrate dev --create-only --name staff_roles`
  из `apps/api`; заметка добавлена в раздел «Миграция» плана.
- **Документация.** Маршрут `/admin/staff` и код `CANNOT_REVOKE_OWN_ADMIN` в `docs/API.md`
  не вносились: по плану документация обновляется в этапе 10.

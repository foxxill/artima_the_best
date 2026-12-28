# Программа продуктовой карты · цикл 3 · этап 3.4: команда бренда и права

**Дата:** 2026-12-28.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.5.4.
**Статус:** закрыт — у бренда появилась команда с шестью ролями, приглашениями по email и
матрицей прав PRODUCT_MAP §4.10, которая проверяется на API и скрывает разделы в UI.

## 1. Что сделано

### 1.1 Схема и миграция

- Миграция `team_roles_invitations`: `shops.ShopRole` (`SHOP_OWNER|SHOP_ADMIN|SHOP_CATALOG|
  SHOP_ORDERS|SHOP_FINANCE|SHOP_VIEWER`), `shops.InvitationStatus` (`PENDING|ACCEPTED|DECLINED|
  REVOKED|EXPIRED`), `shops.ShopMember` (`@@id([shopId, accountId])`, одна роль на бренд,
  `invitedByUserId` без FK, индекс `(accountId)`), `shops.ShopInvitation` (`tokenHash @unique`,
  `email`, `role`, `status`, `expiresAt`, `acceptedAt`/`acceptedByUserId`); CHECK
  `ShopMember_role_chk` и `ShopInvitation_role_chk` (`role <> 'SHOP_OWNER'`), `_email_chk`,
  `_expires_chk` (`expiresAt > createdAt`); частичный уникальный индекс
  `ShopInvitation_pending_uq` по `(shopId, email) WHERE status = 'PENDING'`; шаблон письма
  `team.invitation` (переменные `inviterName`, `brandName`, `roleTitle`, `link`, `webUrl`,
  `expiresAt`).

### 1.2 Домен

- `shops/domain/shop-permissions.ts`: матрица «роль × действие» (9 действий × 6 ролей),
  `shopAccess`, `canViewShop`, `canManageShop`, `shopPermissions`, `assertShopAccess`
  (`403 ROLE_REQUIRED` с `details.action/role/required`), подписи ролей, `INVITABLE_SHOP_ROLES`.
- `shops/domain/shop-team.ts`: `INVITATION_TTL_DAYS = 7`, `TEAM_MEMBER_LIMIT = 2` (P0: владелец
  + два участника), `invitationExpiresAt`, `isInvitationExpired`, `assertInvitationPending`
  (`410 INVITATION_EXPIRED` / `409 INVITATION_ALREADY_USED`), `assertTeamLimit`
  (`409 TEAM_LIMIT_REACHED`), `assertNotOwner` (`409 CANNOT_REMOVE_OWNER`).
- `team.entity.ts` / `team.repository.ts` — участники и приглашения.

### 1.3 Инфраструктура и API

- `PrismaTeamRepository` (`shops."ShopMember"`, `shops."ShopInvitation"`).
- Kernel-порт `shared/kernel/shops/shop-access.port.ts` (`ShopAccessResolver`) и
  `ShopPermissionGuard` + `@ShopPermission(action, level)` в `shared/kernel/web/auth`;
  реализация — `shops.ShopAccessService`, зарегистрирована глобальным `ShopsPortsModule`.
  Гард спрашивает порт, поэтому `catalog`, `orders` и `reviews` не импортируют `shops`.
- `ShopsService.getMyShop` находит бренд и владельцу, и участнику (через `ShopMember`).
- `TeamService`: `GET /api/studio/access`, `GET/POST /api/studio/team`,
  `PATCH/DELETE /api/studio/team/:accountId`, `DELETE /api/studio/team/invitations/:id`,
  `GET /api/auth/invitations/:token`, `POST …/accept`, `POST …/decline`.
- `StudioTeamController` (`@ShopPermission('TEAM', 'FULL')`), `InvitationsController`
  (`OptionalAuthGuard`: вошедшему пароль не нужен, новый аккаунт регистрируется паролем).
- `identity`: `AuthService.registerAccount` (тот же поток, что `POST /auth/register`),
  `findAccountByEmail`; экспортированы `SessionService`, `normalizeEmail`, `isValidEmail`.
- Права на существующих маршрутах: `@ShopPermission` в `StudioController` (`BRAND_SPACE`,
  `AGREEMENT`), `SellerCatalogController` (`CATALOG`), `SellerOrdersController` (`ORDERS`),
  `SellerReviewsController` (`ORDERS`), `ShopsController` (`PATCH /shops/me` — `BRAND_SPACE`),
  `BrandApplicationController` (`BRAND_SPACE`).
- Уведомления: тип события `team.invitation` в реестре `notifications`.
- Ошибки: `INVITATION_INVALID`, `INVITATION_EXPIRED`, `INVITATION_ALREADY_USED`,
  `INVITATION_NOT_FOUND`, `INVITATION_EMAIL_MISMATCH`, `CANNOT_REMOVE_OWNER`,
  `TEAM_LIMIT_REACHED`, `TEAM_MEMBER_EXISTS`, `TEAM_MEMBER_NOT_FOUND`.

### 1.4 Web

- `TeamPage` (`/seller/team`, `STU-29`): владелец и участники, смена роли, удаление, форма
  приглашения с ролью, список приглашений со статусом и сроком, отзыв, лимит P0.
- `InvitationPage` (`/invite/:token`, `AUTH-07`): карточка приглашения, принятие вошедшим
  (без пароля) и новым аккаунтом (пароль), отказ, подсказка про вход под нужным email.
- `SellerNav` скрывает разделы по правам из `GET /api/studio/access` (пока ответа нет —
  показывает всё, API всё равно проверит); ссылка «Команда» только при праве `TEAM`.
- Тесты: `TeamPage.test.tsx` (4), `InvitationPage.test.tsx` (4).

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261228070000_team_roles_invitations/migration.sql`;
- `apps/api/src/modules/shops/domain/shop-permissions.ts` (+ `.spec.ts`), `shop-team.ts`
  (+ `.spec.ts`), `team.entity.ts`, `team.repository.ts`;
- `apps/api/src/modules/shops/infrastructure/prisma-team.repository.ts`;
- `apps/api/src/modules/shops/application/team.service.ts`, `shop-access.service.ts`,
  `dto/team.dto.ts`;
- `apps/api/src/modules/shops/presentation/studio-team.controller.ts`,
  `invitations.controller.ts`, `shops-ports.module.ts`;
- `apps/api/src/shared/kernel/shops/shop-access.port.ts`,
  `apps/api/src/shared/kernel/web/auth/shop-permission.guard.ts`;
- `apps/api/test/e2e/studio-team.e2e-spec.ts`;
- `apps/web/src/features/seller/TeamPage.tsx` (+ `.test.tsx`),
  `apps/web/src/features/auth/InvitationPage.tsx` (+ `.test.tsx`);
- `docs/history/dev_stages/product-map-stage3.4.md` (этот отчёт).

Изменены: `prisma/schema/shops.prisma`, `shops.module.ts`, `shops/index.ts`, `app.module.ts`,
`shops.service.ts` (+ `.spec.ts`), `studio.controller.ts`, `shops.controller.ts`,
`brand-application.controller.ts`, `catalog/presentation/seller-catalog.controller.ts`,
`orders/presentation/seller-orders.controller.ts`, `reviews/presentation/seller-reviews.controller.ts`,
`identity/application/auth.service.ts`, `identity/identity.module.ts`, `identity/index.ts`,
`notifications/domain/notification-event.entity.ts`, `shared/kernel/web/auth/auth.guard.ts`;
web — `api/studio.ts`, `api/types.ts`, `features/seller/queries.ts`, `features/seller/labels.ts`,
`features/seller/SellerNav.tsx`, `app/App.tsx`; документация — `docs/API.md`,
`docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `docs/DEMO.md`, `docs/TESTING.md`,
`docs/STATUS.md`, `docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`,
`apps/web/README.md`.

## 3. Решения

- **Владелец не пишется в `ShopMember`.** Он уже `Shop.ownerUserId` (`@unique`), поэтому
  «владелец один» держится схемой, а не кодом; роль `SHOP_OWNER` в `ShopMember` и
  `ShopInvitation` запрещена CHECK. Роль участника вычисляет `ShopAccessService`: владелец →
  `SHOP_OWNER`, иначе строка `ShopMember`.
- **Приглашения живут в схеме `shops`, а не `identity`** (отличие от плана §4.5.4): владелец
  приглашения — бренд, а `identity` не может импортировать `shops` без цикла
  (`shops → identity` уже есть). Аккаунт по приглашению создаёт `identity` через публичный
  `AuthService.registerAccount`; маршруты `/api/auth/invitations/*` объявлены в `shops`.
- **Права проверяет гард, а не use-case.** `ShopPermissionGuard` спрашивает kernel-порт
  `ShopAccessResolver`, поэтому `catalog`, `orders` и `reviews` помечают хендлеры
  `@ShopPermission(...)` и не импортируют `shops` (иначе цикл `shops → catalog → shops`).
  Владение ресурсом по-прежнему проверяет use-case.
- **Участник получает глобальную роль `SELLER`** при принятии приглашения: без неё
  `RolesGuard` закрыл бы кабинет (`403 ROLE_REQUIRED`). При удалении из команды роль не
  снимается — доступ к бренду пропадает, потому что исчезает `ShopMember` (`404 SHOP_NOT_FOUND`).
- **Лимит P0 = 2 участника** (владелец + два менеджера), ожидающие приглашения считаются:
  иначе бренд мог бы пригласить больше людей, чем разрешено. Повторное приглашение того же
  email не тратит лимит — оно обновляет срок и роль существующей записи.
- **`GET /api/studio/access`** добавлен сверх плана: без него UI не может скрыть недоступные
  разделы, не дублируя матрицу. Пока ответа нет или запрос не удался, `SellerNav` показывает
  всё — API всё равно проверит право.
- **Отзывы бренда отнесены к `ORDERS`** (строка «Заказы, отправки, сообщения» матрицы):
  отдельного действия для UGC в §4.10 нет.
- **Пустое тело `POST …/accept`**: Express 5 не создаёт `req.body` без тела, поэтому схема
  `acceptInvitationSchema` имеет `.default({})` — вошедшему клиенту не нужен пароль.
- **Дрейф схемы:** `prisma migrate dev` предлагал удалить индекс
  `catalog.Product_reviewState_submittedAt_idx` (создан миграцией `moderation_queue`, но в
  `catalog.prisma` не объявлен). Строка `DROP INDEX` из миграции этапа убрана — дрейф
  существовал до этапа 3.4 и остаётся задачей отдельной правки схемы.

## 4. Заглушки

- Новых заглушек нет. Письмо-приглашение идёт через outbox и `FileMailSender` (`ST-01`),
  как остальные письма этапов 0.4–3.3.

## 5. Проверки

- `npm run prisma:validate` — зелёный; миграция `team_roles_invitations` применена
  (`migrate deploy`), клиент сгенерирован.
- `npm run test:unit -w art-shop-backend -- src/modules/shops` — 11 файлов / 162 теста зелёные
  (в т.ч. `shop-permissions.spec.ts` — 59 тестов на все пары «роль × действие»).
- `npm run test:e2e -w art-shop-backend -- test/e2e/studio-team.e2e-spec.ts` — 11 тестов зелёные.
- `npm run api:check` — зелёный: eslint, depcruise (535 модулей, нарушений нет), tsc, unit
  85 файлов / 795 тестов, e2e/integration 50 файлов / 346 тестов.
- `npm run web:check` — зелёный: eslint, tsc, vitest 77 файлов / 349 тестов.

## 6. Ограничения и риски

- Лимит команды — константа `TEAM_MEMBER_LIMIT = 2` (P0); тарифы и расширение лимита — вне
  этапа.
- Реквизиты выплат (`REQUISITES`) и `PAYOUTS` есть в матрице, но самих экранов выплат ещё нет
  (этап 9.6) — право проверяется на будущих маршрутах.
- Возвраты и споры (`RETURNS`) в матрице есть, маршрутов возвратов пока нет (цикл 8).
- Удалённый участник сохраняет глобальную роль `SELLER`: кабинет бренда ему закрыт
  (`404 SHOP_NOT_FOUND`), но он может создать собственный бренд.
- Ручной сценарий `DEMO.md` §8.14 автоматикой не заменяется — в браузере не прогонялся.
- Дрейф индекса `catalog.Product_reviewState_submittedAt_idx` (см. §3) остаётся.

## 7. Следующий шаг

Этап 3.5 плана — 2FA и требования для брендов и staff.


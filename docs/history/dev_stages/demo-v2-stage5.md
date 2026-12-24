# «Демо v2» · Этап 5 — Админка: покупатели

**Дата:** 2026-12-24. **Статус:** закрыт по коду и автоматическим проверкам.
**План:** [`docs/product/demo-v2-plan.md`](../../product/demo-v2-plan.md), раздел «Этап 5».

## Что сделано

1. **API `/api/admin/accounts` (`MOD identity`).** Новый `AdminAccountsController`:
   - `GET /api/admin/accounts?q=&status=&role=&cursor=&limit=` — `q` (регистронезависимая
     подстрока email), фильтры `status` (`ACTIVE|BLOCKED|DELETED`) и `role`, keyset-курсор
     `(createdAt, id)`, ответ `{ items, nextCursor }`; `limit` 20 / максимум 50;
   - `GET /api/admin/accounts/:id` — аккаунт, роли, `createdAt`, `lastLoginAt` и профиль через
     `UsersService.getProfile` (`profile: null`, если профиль ещё не создавался); без пароля и
     сессий;
   - `PATCH /api/admin/accounts/:id/status` — `{ status: 'ACTIVE' | 'BLOCKED' }`; возвращает
     обновлённый аккаунт; повторная установка того же статуса идемпотентна.
2. **Роли.** Чтение списка и карточки — `ADMIN` и `MODERATOR`, смена статуса — только `ADMIN`
   (гварды `AuthGuard` + `RolesGuard`, `@Roles` на классе и на `PATCH`). Это осознанно приводит
   §5.1 плана («только ADMIN») к смыслу §5.2 («вкладка `ADMIN`/`MODERATOR` — просмотр,
   изменение только `ADMIN`»).
3. **Доменные правила и ошибки.** `409 CANNOT_BLOCK_SELF` (блокировка себя),
   `409 ACCOUNT_DELETED` (смена статуса `DELETED` — предохранитель от «воскрешения»
   soft-deleted аккаунта), `404 ACCOUNT_NOT_FOUND`, `422 INVALID_CURSOR`,
   `403 ROLE_REQUIRED` (существующий). Блокировка действует сразу: `IdentityAccessTokenVerifier`
   уже читает статус из БД на каждом запросе (`403 ACCOUNT_BLOCKED`), `refresh` отзывает семейство.
4. **Курсор и репозиторий.** Новый `domain/account-cursor.ts` (base64url `v1|createdAt|id`,
   как `moderation-cursor`); в `AccountRepository` добавлены `listForAdmin` (фильтры, keyset,
   `take: limit + 1`), `findForAdmin`, `setStatus` (`updateMany` с `status != DELETED`);
   доменный тип `AdminAccount` расширяет `Account` полем `createdAt` (публичный `Account` не
   менялся — минимум регрессии в login/register/session).
5. **Логирование.** Смена статуса пишется в `Logger.warn` только с id аккаунта, статусами и
   `actorUserId` — без email и телефона (PII). Отдельной таблицы событий в этом цикле нет
   (как и планировалось; `AccountStatusEvent` — в `ROADMAP.md`).
6. **Web API.** `api/admin.ts`: `listAdminAccounts`, `getAdminAccount`, `setAccountStatus`;
   типы `AdminAccount`, `AdminAccountDetail`, `AdminAccountList`, `AdminAccountListQuery`
   в `api/types.ts`.

7. **Web: `ui/ConfirmDialog.tsx`.** Переиспользуемое модальное подтверждение: `role="dialog"`,
   `aria-modal`, `aria-labelledby`, начальный фокус на «Отмена», Escape закрывает, Tab зациклен,
   фокус возвращается на триггер, ошибка и `pending` показываются внутри диалога.
8. **Web: раздел «Покупатели».** Новый `features/admin/BuyersPage.tsx`: поиск по email, фильтры
   статуса и роли, «Сбросить», список (email, статус, роли, регистрация) с
   `useInfiniteQuery` + «Показать ещё», карточка справа (роли, профиль, последний вход,
   регистрация) и блокировка/разблокировка через `ConfirmDialog`; кнопка только у `ADMIN`,
   модератор видит пояснение; ошибки (`CANNOT_BLOCK_SELF` и др.) показываются в диалоге; тосты,
   инвалидация `['admin-accounts']` и `['admin-account', id]`.
9. **Навигация.** Вкладка «Покупатели» в `AdminLayout` (`ADMIN`, `MODERATOR`) и маршрут
   `/admin/buyers` под `RequireRole roles={['ADMIN', 'MODERATOR']}`.
10. **Тесты.**
    - API unit: новый `domain/account-cursor.spec.ts` (2) и
      `application/admin-account.service.spec.ts` (12: список и курсор, фильтры, `INVALID_CURSOR`,
      карточка и `profile: null`, 404, блокировка/разблокировка, идемпотентность, self-block,
      `ACCOUNT_DELETED`, лог без email);
    - API e2e: новый `test/e2e/admin-accounts.e2e-spec.ts` (7: права `401/403`/`ROLE_REQUIRED`,
      чтение модератором, поиск и фильтры, валидация query, keyset-пагинация, карточка и
      `profile: null`, полный цикл «блокировка → `ACCOUNT_BLOCKED` на текущем токене и входе →
      разблокировка → вход», self-block, `ACCOUNT_DELETED`, `DELETED` в теле → `422`);
    - web: новые `features/admin/BuyersPage.test.tsx` (10), `ui/ConfirmDialog.test.tsx` (3),
      `api/admin.test.ts` (4).
11. **Документация.** `docs/API.md` (раздел «Покупатели», коды `CANNOT_BLOCK_SELF`,
    `ACCOUNT_DELETED`, семантика `ACCOUNT_BLOCKED`), `docs/SECURITY.md` (строка про PII в
    админке покупателей, ограничение сузилось до раздела заказов), `docs/ARCHITECTURE.md` §3/§10,
    `docs/DATA-MODEL.md` (семантика `Account.status`), `apps/web/README.md` (маршрут, раздел,
    «Чего нет»), `docs/DEMO.md` (§4.10, §4.8, §7).

## Файлы

Созданы:
- `apps/api/src/modules/identity/domain/account-cursor.ts`
- `apps/api/src/modules/identity/domain/account-cursor.spec.ts`
- `apps/api/src/modules/identity/application/dto/admin-accounts.dto.ts`
- `apps/api/src/modules/identity/application/admin-account.service.ts`
- `apps/api/src/modules/identity/application/admin-account.service.spec.ts`
- `apps/api/src/modules/identity/presentation/admin-accounts.controller.ts`
- `apps/api/test/e2e/admin-accounts.e2e-spec.ts`
- `apps/web/src/ui/ConfirmDialog.tsx`, `apps/web/src/ui/ConfirmDialog.test.tsx`
- `apps/web/src/features/admin/BuyersPage.tsx`, `BuyersPage.test.tsx`
- `apps/web/src/api/admin.test.ts`
- `docs/history/dev_stages/demo-v2-stage5.md` (этот отчёт)

Изменены (API):
- `modules/identity/domain/account.entity.ts`, `modules/identity/domain/account.repository.ts`
- `modules/identity/infrastructure/prisma-account.repository.ts`
- `modules/identity/identity.module.ts`, `modules/identity/index.ts`

Изменены (web):
- `api/admin.ts`, `api/types.ts`
- `features/admin/AdminLayout.tsx`, `app/App.tsx`

Документация: `docs/API.md`, `docs/SECURITY.md`, `docs/ARCHITECTURE.md`, `docs/DATA-MODEL.md`,
`docs/DEMO.md`, `apps/web/README.md`, `docs/product/demo-v2-plan.md`,
`docs/history/dev_stages/README.md`.

## Решения

- **Роли: чтение `ADMIN` + `MODERATOR`, мутация только `ADMIN`.** В плане §5.1 и §5.2
  расходились; выбран вариант, при котором вкладка «Покупатели» работает для модератора в
  режиме просмотра, а деструктивное действие остаётся админу. Отражено в `API.md`, `SECURITY.md`
  и этом отчёте.
- **`ACCOUNT_DELETED` — предохранитель сверх плана.** Без проверки текущего `DELETED` админка
  могла бы вернуть доступ soft-deleted аккаунту; теперь `PATCH` меняет только `ACTIVE` ↔
  `BLOCKED`, а `DELETED` отвечает `409`.
- **`AdminAccount` вместо расширения `Account`.** Дата регистрации нужна только админке; так
  login/register/session и их тесты не менялись.
- **Профиль best-effort.** `UsersService.getProfile` может бросить `PROFILE_NOT_FOUND` (аккаунт
  без профиля) — карточка отдаёт `profile: null` и не падает.
- **Лог без PII.** В `Logger.warn` — только id/статусы/актор; email и телефон в логи не попадают
  (зафиксировано в `SECURITY.md`).
- **Модальное подтверждение — свой `ConfirmDialog`.** Готового modal-компонента в `ui/` не было;
  сделан доступный диалог без зависимостей (`role="dialog"`, focus trap, Escape, возврат фокуса).
- **Ссылка «Заказы покупателя» не добавлена:** маршрута `/admin/orders` ещё нет, он появится на
  этапе 6; карточка готова принять ссылку без переделки.

## Проверки

- `npm run check:all` — **exit 0** (API: eslint → depcruise (344 модуля, 937 зависимостей,
  нарушений нет) → typecheck → unit 51 файл / 354 теста → e2e 26 файлов / 169 тестов; web:
  eslint → tsc → vitest 41 файл / 154 теста).
- `npm run api:build` — exit 0; `npm run web:build` — exit 0 (предупреждение Vite о чанке —
  существующее ограничение сборки).
- Точечно: `npm run test:unit -w art-shop-backend -- src/modules/identity` (7 файлов / 33
  теста), `npm run test:e2e -w art-shop-backend -- test/e2e/admin-accounts.e2e-spec.ts` (7),
  `npm run test -w art-shop-web -- src/features/admin/BuyersPage.test.tsx
  src/ui/ConfirmDialog.test.tsx src/api/admin.test.ts` (3 файла / 17 тестов).
- ESLint (react-hooks/refs) в ходе прогона поймал обновление ref во время рендера в
  `ConfirmDialog`; исправлено через `useEffect`, после чего `web:check` и `check:all` зелёные.

## Ограничения и риски

- ручной браузерный сценарий `docs/DEMO.md` §4.10 («заблокировал → вход запрещён →
  разблокировал») не выполнялся — нужен живой стенд; ручные прогоны этапов 1–4 также не закрыты;
- отдельной таблицы `AccountStatusEvent` нет (по плану — следующий цикл): факт смены статуса
  есть только в логе приложения (`Logger.warn`, без PII); аудит-трейл в БД не ведётся;
- защита от блокировки ограничена self-block (`CANNOT_BLOCK_SELF`): админ может заблокировать
  другого админа или модератора; последний активный админ не блокируется только потому, что
  себя блокировать нельзя — отдельной проверки «последний администратор» в плане не было;
- поиск `q` — `contains` без индекса по подстроке: на демо-объёмах это seq scan по
  `identity.Account`; при росте базы понадобится trigram-индекс;
- email, имя и телефон покупателя видит `MODERATOR` (только чтение); это осознанное решение
  из §5.2, зафиксировано в `docs/SECURITY.md`;
- ссылка «Заказы покупателя» появится на этапе 6 вместе с маршрутом `/admin/orders`.

## Следующий шаг

Этап 6 — «Админка: заказы (read-only)» (`docs/product/demo-v2-plan.md`, раздел «Этап 6»).
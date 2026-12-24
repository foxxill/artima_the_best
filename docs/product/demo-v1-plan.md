# ARTIMA — план доработки «Демо v1»

**Статус:** этапы 0–9 закрыты (ADR-0003 и отчёты `docs/history/dev_stages/demo-v1-stage1.md`
… `demo-v1-stage9.md`). Этап 10 выполнен по документации и автоматическим проверкам
(`demo-v1-stage10.md`); ручной браузерный прогон, 375 px и клавиатура выполняются по
чек-листу `docs/DEMO.md` §4.
**Дата:** 2026-12-24.
**Основа:** [`docs/main_spec/ARTIMA_Product_and_Brand_Strategy_v1.0.md`](../main_spec/ARTIMA_Product_and_Brand_Strategy_v1.0.md).
**Как читать:** это задание для исполнителя: атомарные шаги с путями, именами и критериями проверки.

## 0. Контекст для исполнителя

### Решения владельца

| Вопрос | Решение |
|---|---|
| Цель ближайшего этапа | демо для брендов и партнёров (полировка витрины и сценариев) |
| Юрисдикция | Россия, есть юрлицо/ИП; оплата пока тестовая (`fake`) |
| Как бренд попадает на площадку | заявка на сайте, решение в админке |
| Уже созданные демо-магазины | считаются одобренными |
| Команда | несколько сотрудников с разными правами |
| Проверка товаров | товары одобренного бренда публикуются сразу; модератор может скрыть |
| Редакция | подборки собираются вручную |
| Название продавца в интерфейсе | «Бренд» |
| Категории | 6 категорий из стратегии |
| Оплата нескольких брендов | по очереди, с автопереходом к следующему заказу |
| ARTIMA AI | отложен (включая поиск по фото) |
| Фото покупателей во внешний сервис | не отправлять |
| Дополнительно | избранное, подписка на бренд, отзывы |
| Восстановление пароля, письма | отложено: нужен сервис отправки писем |
| Язык, валюта, дизайн | русский, рубли, текущий дизайн |

### Решения, принятые при подготовке плана

При желании владелец может их изменить до начала соответствующего этапа.

- **Роли команды:** `ADMIN` (всё + управление командой), `MODERATOR` (заявки брендов, скрытие товаров, отзывы), `EDITOR` (подборки).
- **Отзывы:** только после подтверждённого получения заказа (`COMPLETED`), один отзыв на товар от покупателя, публикуется сразу, модератор может скрыть с причиной.
- **Категории:** корень `povsednevnost` упраздняется, его подкатегории распределяются по новым шести корням.

### Обозначения путей

Полный путь = префикс + путь:

- `ROOT` = `c:\_my_projects\art_shop`
- `API` = `c:\_my_projects\art_shop\apps\api`
- `MOD` = `c:\_my_projects\art_shop\apps\api\src\modules`
- `WEB` = `c:\_my_projects\art_shop\apps\web\src`

### Обязательные правила

- Соблюдать `ROOT\CONTRIBUTING.md`: ESM-импорты с `.js`; Prisma только в `infrastructure`; чужие модули только через `index.ts`; чужие схемы не читать.
- Не включать `@typescript-eslint/consistent-type-imports`: это ломает DI Nest.
- Новых зависимостей не добавлять. Документация и комментарии — на русском.
- Идентификаторы `shop` в коде и URL `/shops/...` **не переименовывать**: меняются только надписи в интерфейсе.
- Этапы выполнять по порядку. Следующий этап начинать только после зелёных проверок предыдущего.
- Деньги — целые копейки с суффиксом `Minor`.

### Миграция (порядок действий для любого изменения схемы)

1. Изменить `API\prisma\schema\*.prisma`.
2. Создать пустую миграцию **точно в такой форме** (корневой `npm run migrate:dev -- …` аргументы не пробрасывает):
   `npm run migrate:dev -w art-shop-backend -- --create-only --name <имя>`.
   После выполнения проверить, что появилась папка `API\prisma\migrations\<timestamp>_<имя>\migration.sql`.
   В PowerShell `--` может не дойти до npm и Prisma получит `migrate dev <имя>` (висит на
   приглашении); тогда запустить напрямую из `API`: `npx prisma migrate dev --create-only --name <имя>`.
3. Прочитать SQL. Удалить не относящиеся к задаче `DROP INDEX` и `DROP CONSTRAINT`: в базе есть ручные индексы.
4. Применить: `npm run migrate:deploy`, затем `npm run prisma:generate` и `npm run prisma:validate`.
5. Если Prisma предлагает reset базы — остановиться и спросить владельца.

**Правило про enum-значения.** Prisma выполняет миграцию одной транзакцией, а PostgreSQL
не разрешает использовать новое значение `ALTER TYPE … ADD VALUE` в той же транзакции.
Поэтому в миграции, где добавляются значения enum (`MODERATOR`, `EDITOR` в этапе 2;
`PENDING_REVIEW`, `CHANGES_REQUESTED`, `REJECTED` в этапе 3), **не должно быть**
`INSERT`/`UPDATE` с этими значениями. Типы колонок (`"identity"."Role"[]`) и
`DEFAULT 'DRAFT'` (значение уже существует) допустимы. Если Prisma сгенерировала в одном
файле и `ALTER TYPE`, и вставки с новыми значениями — разделить на две миграции.

### Как запускать проверки

1. Поднять БД: `docker start art_shop_pg` — контейнер `art_shop_pg`, порт 5433 (создан вне
   этого compose-проекта, поэтому `docker compose up` его не поднимает и создаёт пустые
   сеть/том). MinIO для тестов не нужен: `InMemoryObjectStorage`.
2. Проверки этапа (см. ниже). Один файл e2e быстрее гонять отдельно:
   `npm run test:e2e -w art-shop-backend -- test/e2e/<файл>`; unit:
   `npm run test:unit -w art-shop-backend -- src/modules/<путь>`.
3. `npm run api:check` = eslint → depcruise → tsc → unit → e2e/integration;
   `npm run web:check` = eslint → tsc → vitest. Оба должны быть зелёными до перехода
   к следующему этапу.

### Проверки этапа

- `npm run api:check`
- `npm run web:check`
- `npm run api:build`
- `npm run web:build`
- База для тестов: контейнер `art_shop_pg` (порт 5433), тестовая БД `art_shop_test`.

---

## Этап 0. Подготовка

1. План уже лежит в `ROOT\docs\product\demo-v1-plan.md`, строка в таблице `ROOT\docs\product\README.md` со статусом «план (2026-12-24)» уже добавлена (коммит `869d7f0`) — только проверить, что она на месте.
2. Создать `ROOT\docs\decisions\0003-brand-approval-and-curation.md` (ADR): контекст (стратегия, §6 Mixed Curation и §15), решения из раздела 0, последствия и компромиссы.
3. Поднять БД (`docker start art_shop_pg`), выполнить `npm run check:all` и зафиксировать результат до изменений.

**Проверка:** все тесты зелёные. Если нет — сообщить владельцу до начала работ.

---

## Этап 1. Покупка (без миграций)

### 1.1. Оплата нескольких заказов по очереди

1. `WEB\api\orders-types.ts`: в интерфейс `Order` добавить `checkoutId: string` (API его уже возвращает: `OrderRecord.checkoutId` в `OrderDetails`, менять API не нужно).
2. Создать `WEB\features\orders\nextUnpaid.ts`:
   - `findNextUnpaidOrder(orders: readonly Order[], current: Order): Order | null` — на вход полный `Order` (нужен `checkoutId`), на выход `Order | null`;
   - фильтр: тот же `checkoutId`, статус `PENDING_PAYMENT`, другой `id`; сортировка по `number` (возрастание), вернуть первый;
   - рядом (в этом же файле) хелпер `checkoutPosition(orders, current): { index: number; total: number }` — `total` = число заказов с тем же `checkoutId`, `index` = позиция текущего в списке, отсортированном по `number` (1-based).
3. `WEB\features\orders\SbpPayPage.tsx` и `WEB\features\orders\DevPayPage.tsx` устроить так:
   - `export function SbpPayPage()` содержит **только** `const { id } = useParams()` и рендерит `<SbpPayView key={id ?? ''} id={id ?? ''} />`; `DevPayPage` — аналогично;
   - **все** хуки (`useOrder(id)`, `usePayOrder()`, `useNavigate()`, оба `useState`) перенести во внутренний `SbpPayView`/`DevPayView` — иначе нарушится правило хуков (сейчас `useState` объявлен до ранних возвратов);
   - после успешного `approve`: `const orders = await listOrders()` (импорт из `../../api/orders`), `const next = findNextUnpaidOrder(orders, data)`; если `next` есть — ``navigate(`/pay/sbp/${next.id}`)`` (соответственно `/dev/pay/${next.id}`); если `next` нет или `listOrders()` упал — ``navigate(`/orders/${data.id}`)``. Весь блок обернуть в `try/catch` с фолбэком на `/orders/${data.id}`;
   - `decline`: поведение прежнее (`/orders/:id`);
   - если заказов с тем же `checkoutId` больше одного — показать «Заказ N из M»: список брать через существующий хук `useOrders()` (`features\orders\queries.ts`), позицию — через `checkoutPosition(orders, data)`; пока список не загружен, строку не показывать.
4. `WEB\features\orders\CheckoutPage.tsx`: при `groups.length > 1` показать «Будет создано N заказов, по одному на бренд. Они отправляются отдельно, сроки и стоимость доставки различаются».

**Проверка:**
- unit-тест `findNextUnpaidOrder` (и `checkoutPosition`) в `WEB\features\orders\nextUnpaid.test.ts`;
- новый `WEB\features\orders\SbpPayPage.test.tsx`: мокать **только** `../../api/orders` (`getOrder`, `payOrder`, `listOrders`) — страница сессию не использует. Роутер: `MemoryRouter` + `Routes` с `/pay/sbp/:id` и заглушками `/orders` и `/orders/:id` (например `<div>страница заказа</div>`). Данные: `getOrder('o1')` → заказ `o1` (`checkoutId: 'c1'`, `status: 'PENDING_PAYMENT'`, `number: 'HM-2026-000001'`); `payOrder` резолвит `{ orderId: 'o1', status: 'PAID', paymentStatus: 'SUCCEEDED' }`; `listOrders` → `[o1 (PAID), o2 (PENDING_PAYMENT, checkoutId: 'c1', number: 'HM-2026-000002')]`; `getOrder('o2')` → второй заказ. Проверить: после клика «Я оплатил через СБП» открылся экран второго заказа; клик по нему вызывает `payOrder` с `orderId: 'o2'` и **другим** `key` (ключи идемпотентности пересозданы, т.к. компонент перемонтирован по `key={id}`).

### 1.2. Защита от повторного заказа

1. `MOD\orders\domain\order.repository.ts`: добавить `findPendingByBuyerAndVariants(buyerUserId: string, variantIds: readonly string[]): Promise<{ orderId: string; number: string } | null>`.
2. `MOD\orders\infrastructure\prisma-order.repository.ts`: реализовать через `order.findFirst({ where: { status: 'PENDING_PAYMENT', buyerUserId, items: { some: { variantId: { in } } } }, orderBy: { createdAt: 'asc' }, select: { id: true, number: true } })`, вернуть `{ orderId: row.id, number: row.number }`.
3. `MOD\orders\application\checkout.service.ts`, метод `checkout()`: в первом `try`, сразу после проверки `CART_EMPTY`:
   ```ts
   const pending = await this.orders.findPendingByBuyerAndVariants(
     buyerUserId,
     [...new Set(cart.items.map((item) => item.variantId))],
   );
   if (pending) {
     throw DomainError.conflict('UNPAID_ORDER_EXISTS', 'У вас уже есть неоплаченный заказ', {
       orderId: pending.orderId,
       number: pending.number,
     });
   }
   ```
   Существующий `catch` сам вызовет `this.idempotency.abort(...)`, поэтому повтор с новым ключом после отмены/оплаты пройдёт. `meta` уходит в `details` ответа (проверено `domain-error-body.ts`).
4. `CheckoutPage.tsx`: для `ApiError` с `code === 'UNPAID_ORDER_EXISTS'` показать ссылку на `/orders/{orderId}` (`error.details`).
5. В `docs\API.md` (реестр кодов) добавить `UNPAID_ORDER_EXISTS` (409).

Корзину до оплаты не очищать: это действующее поведение, оно покрыто тестами.
Проверено, что существующие тесты этот 409 не ломают: `orders.e2e-spec.ts` (гоночный тест — разные покупатели),
`cart-availability.e2e-spec.ts` (покупатели A/B), `orders-manual.e2e-spec.ts` (заказы последовательно оплачиваются/отменяются).

**Проверка:** e2e в `API\test\e2e\orders-manual.e2e-spec.ts`: повторный checkout с новым ключом даёт 409 `UNPAID_ORDER_EXISTS`; после отмены заказа проходит.

### 1.3. Карточка товара

`WEB\features\product\ProductPage.tsx`:

- внешний `ProductPage` читает **только** `useParams` и рендерит ``<ProductView key={`${shopSlug}/${productSlug}`} shopSlug={shopSlug} productSlug={productSlug} />``;
- **все** хуки переносятся в `ProductView`: `useQuery` карточки, `useSimilarProducts(card.data?.id ?? '')`, `useSession`, `useAddToCart`, `useNavigate`, `useLocation`, `useState` (`variantId`, `activeImage`, `cartError`, `added`). Сейчас `useSimilarProducts` вызывается до ранних возвратов — сохранить это;
- `activeImage: number` (индекс), главное фото — `product.imageUrls[activeImage] ?? product.imageUrls[0]`;
- миниатюры: рендерить **все** `product.imageUrls` (сейчас `slice(1, 5)`), каждая — `<button type="button">` с ``aria-label={`Фото ${index + 1}`}`` и `aria-pressed={activeImage === index}`;
- срок изготовления: `const leadTimeDays = selected?.leadTimeDays ?? product.leadTimeDays` и выводить его вместо `product.leadTimeDays`;
- состояние сбрасывается при смене товара за счёт `key`.

**Проверка:** новый `WEB\features\product\ProductPage.test.tsx`: клик по миниатюре меняет главное фото. Мокать нужно три модуля: `../../api/catalog` (`getProductCard`), `../../api/search` (`getSimilarProducts` → `{ items: [] }`), `../../api/auth` (`getMe` → `null`). Рендер в `QueryClientProvider` + `MemoryRouter` + `Routes` (`/shops/:shopSlug/products/:productSlug`). В карточке минимум два фото; проверить, что `img` главного фото меняет `src` после клика по кнопке с `aria-label="Фото 2"`.

### 1.4. Новые товары в поиске

Проблема: товар без вектора не находится умным поиском, пока его не обработал воркер.

1. `MOD\search\domain\search-result.entity.ts`: в `TextSearchInput` добавить `withoutEmbeddingModel?: string`.
2. `MOD\search\infrastructure\prisma-search.repository.ts`, `searchByText`: добавить условие (в конец `WHERE`, после фильтров цены):
   ```sql
   AND (${model}::text IS NULL OR NOT EXISTS (
     SELECT 1 FROM "search"."ProductEmbedding" pe
      WHERE pe."productId" = d."productId"
        AND pe."model" = ${model}::text
        AND pe."embedding" IS NOT NULL
   ))
   ```
   где `const model = input.withoutEmbeddingModel ?? null;`. Колонка `embedding` nullable — проверка `IS NOT NULL` обязательна.
3. `MOD\search\application\search.service.ts`, `searchProducts`: при наличии вектора выполнить два запроса и объединить:
   ```ts
   const [vectorRows, plainRows] = await Promise.all([
     this.search.searchByVector({ ...filters, vector, model: this.provider.model }),
     this.search.searchByText({ ...filters, query: query.q, withoutEmbeddingModel: this.provider.model }),
   ]);
   const rows = [...plainRows, ...vectorRows].slice(0, filters.limit);
   ```
   В degraded-ветке (`vector === null`) вызов `searchByText({ ...filters, query })` не менять (без `withoutEmbeddingModel`).
4. `MOD\search\application\search.service.spec.ts`: `searchByText`-мок уже есть; поправить тест «векторная выдача…» — теперь ожидать `searchByText` с `{ ...filters, query: 'плед', withoutEmbeddingModel: 'fake-model' }` (было `not.toHaveBeenCalled()`), а `searchByVector` — как раньше. Добавить тест «необработанные товары идут первыми и обрезаются по limit». Тесты degraded-ветки (строки с `toHaveBeenCalledWith({ query: 'плед', shopIds, inStock, limit })`) остаются валидными.

**Проверка:** integration-тест (в `API\test\integration\search.integration-spec.ts`): опубликованный документ без записи в `ProductEmbedding` находится по слову из названия при переданном `withoutEmbeddingModel`; существующие тесты поиска проходят.

---

## Этап 2. Роли команды

1. `API\prisma\schema\identity.prisma`:
   - в `Role` добавить `MODERATOR`, `EDITOR`;
   - модель `RoleChangeEvent`:
     `id String @id @default(uuid(7))`, `accountId String`, `roles Role[]`, `actorUserId String`, `createdAt DateTime @default(now())`,
     `@@index([accountId, createdAt])`, `@@schema("identity")`; связь с `Account` — `@relation(fields: [accountId], references: [id], onDelete: Cascade)` и обратное поле в `Account`;
   - миграция `staff_roles`. **Не вставлять** в эту миграцию строки со значениями `MODERATOR`/`EDITOR` (см. «Правило про enum-значения»).
2. `MOD\identity\domain\account.entity.ts`: расширить константу `ROLES` (`['BUYER', 'SELLER', 'ADMIN', 'MODERATOR', 'EDITOR']`) и добавить `export const STAFF_ROLES = ['ADMIN', 'MODERATOR', 'EDITOR'] as const; export type StaffRole = (typeof STAFF_ROLES)[number];`.
3. `MOD\identity\infrastructure\identity-access-token-verifier.ts`: брать `roles: account.roles` из БД, а не из токена (строка 38: `roles: user.roles` → `roles: account.roles`). Тогда отзыв прав действует сразу, без ожидания 15 минут. Комментарий класса поправить: роли теперь тоже из БД.
4. `MOD\identity\domain\account.repository.ts` и `MOD\identity\infrastructure\prisma-account.repository.ts`:
   - `listStaff(): Promise<Account[]>` — аккаунты, у которых есть хотя бы одна `STAFF_ROLES`; `roles` в ответе — только staff-роли; сортировка по email;
   - `setStaffRoles(accountId: string, roles: readonly StaffRole[], actorUserId: string): Promise<Account>` — одна `prisma.$transaction`: удалить staff-роли аккаунта, которых нет в новом наборе, добавить недостающие (`createMany … skipDuplicates`), вставить `RoleChangeEvent { accountId, roles: [...roles], actorUserId }`. Роли `BUYER`/`SELLER` не трогать. Пустой массив `roles` допустим.
5. `MOD\identity\application\auth.service.ts`:
   - `listStaff(): Promise<Account[]>` — прокси к репозиторию;
   - `setStaffRoles(actorId: string, email: string, roles: readonly StaffRole[]): Promise<Account>`:
     - аккаунт по email не найден — `404 ACCOUNT_NOT_FOUND`;
     - `account.id === actorId` и `'ADMIN'` не входит в `roles` — `409 CANNOT_REVOKE_OWN_ADMIN`;
     - иначе `accounts.setStaffRoles(account.id, roles, actorId)`.
6. Создать `MOD\identity\presentation\admin-staff.controller.ts`:
   - `GET /admin/staff` → `{ userId, email, roles }[]` (роли — только staff);
   - `PUT /admin/staff` body (zod): `email: z.string().trim().toLowerCase().pipe(z.email())`, `roles: z.array(z.enum(['ADMIN', 'MODERATOR', 'EDITOR'])).max(3).refine(без дублей)` → возвращает того же сотрудника;
   - `@UseGuards(AuthGuard, RolesGuard)`, `@Roles('ADMIN')`;
   - зарегистрировать контроллер в `identity.module.ts` (в `controllers`).
7. Создать `API\scripts\grant-role.mjs` (`import 'dotenv/config'`, `pg`, как `search-rebuild.mjs`):
   - аргументы: `node scripts/grant-role.mjs <email> <ROLE> [ROLE ...]`;
   - SQL: `INSERT INTO identity."AccountRole" ("accountId", "role", "grantedAt") SELECT "id", $2::"identity"."Role", now() FROM identity."Account" WHERE "email" = $1 ON CONFLICT ("accountId", "role") DO NOTHING`;
   - если `rowCount === 0` — проверить `SELECT 1 FROM identity."Account" WHERE "email" = $1`: нет аккаунта — понятная ошибка и `process.exit(1)`;
   - в `API\package.json` добавить `"staff:grant": "node scripts/grant-role.mjs"`.
8. Web:
   - `WEB\api\types.ts`: `Role = 'BUYER' | 'SELLER' | 'ADMIN' | 'MODERATOR' | 'EDITOR'`;
   - `WEB\features\profile\roles.ts`: «Модератор», «Редактор»; для `SELLER` — «Бренд»;
   - создать `WEB\app\RequireRole.tsx` (props `roles: readonly Role[]`, `children`; по образцу `RequireAuth.tsx`: `useSession()`, `isPending` → `PageLoading`, нет сессии → `/login`, нет нужной роли → `<Navigate to="/" replace />`);
   - создать `WEB\features\admin\AdminLayout.tsx` (вкладки по ролям: сотрудник видит «Бренды» и «Отзывы», `EDITOR` — «Подборки», `ADMIN` — «Команда»; общие вкладки добавляются в этапах 4 и 7), `WEB\features\admin\StaffPage.tsx`, `WEB\api\admin.ts` (`listStaff`, `setStaffRoles`);
   - маршруты `/admin`, `/admin/staff` в `WEB\app\App.tsx` (обернуть в `RequireAuth` + `RequireRole`); ссылку «Админка» в `AppLayout.tsx` показывать только сотрудникам (`ADMIN|MODERATOR|EDITOR`).

**Проверка:** новый `API\test\e2e\admin-staff.e2e-spec.ts`:
- покупатель на `GET /api/admin/staff` получает 403 `ROLE_REQUIRED`;
- админа в тесте создать через БД: `await prisma.accountRole.create({ data: { accountId, role: 'ADMIN' } })` — **cookie перевыпускать не нужно**: после шага 3 роли читаются из БД, и тот же агент сразу проходит `RolesGuard` (это и проверяет тест);
- админ назначает модератора (`PUT /api/admin/staff`) → `GET /api/admin/staff` показывает роли; после снятия роли тот же cookie сразу получает 403.

---

## Этап 3. Допуск брендов

### 3.1. Данные

1. `API\prisma\schema\shops.prisma`:
   - в `ShopStatus` добавить `PENDING_REVIEW`, `CHANGES_REQUESTED`, `REJECTED`;
   - `Shop.status @default(DRAFT)`, поле `returnPolicy String?`;
   - `BrandApplication`: `shopId String @id`, `legalName String`, `inn String`, `contactPerson String`, `contactEmail String`, `portfolioUrls String[]`, `productionDescription String`, `rightsConfirmedAt DateTime`, `reviewMessage String?` (публичный текст решения, его видит бренд), `submittedAt DateTime`, `updatedAt DateTime @updatedAt`;
   - `ShopModerationEvent`: `id String @id @default(uuid(7))`, `shopId String`, `fromStatus ShopStatus`, `toStatus ShopStatus`, `action String`, `internalReason String?`, `publicMessage String?`, `actorUserId String`, `createdAt DateTime @default(now())`; `@@index([shopId, createdAt])`;
   - обе модели связаны с `Shop` (`@relation(fields: [shopId], references: [id], onDelete: Cascade)` + обратные поля в `Shop`), `@@schema("shops")`;
   - миграция `brand_approval`. Существующие `ACTIVE` остаются `ACTIVE`; `UPDATE` статусов не добавлять; **не вставлять** в миграцию строки с новыми значениями `ShopStatus` (см. «Правило про enum-значения»).

### 3.2. Правила переходов

Создать `MOD\shops\domain\shop-moderation.ts`:

```ts
export type ShopModerationAction =
  | 'SUBMIT' | 'APPROVE' | 'REQUEST_CHANGES' | 'REJECT' | 'SUSPEND' | 'REINSTATE' | 'RECHECK';
export function nextShopStatus(current: ShopStatus, action: ShopModerationAction): ShopStatus;
```

| Действие | Из | В |
|---|---|---|
| `SUBMIT` (бренд) | DRAFT, CHANGES_REQUESTED, REJECTED | PENDING_REVIEW |
| `APPROVE` | PENDING_REVIEW | ACTIVE |
| `REQUEST_CHANGES` | PENDING_REVIEW | CHANGES_REQUESTED |
| `REJECT` | PENDING_REVIEW | REJECTED |
| `SUSPEND` | ACTIVE | SUSPENDED |
| `REINSTATE` | SUSPENDED | ACTIVE |
| `RECHECK` | ACTIVE, SUSPENDED | PENDING_REVIEW |

- Иначе — `DomainError.precondition('INVALID_STATUS_TRANSITION', …)` (412; так же этот код используется в `orders`/`catalog`).
- `internalReason` обязателен для всех решений, кроме `APPROVE` → `DomainError.validation('MODERATION_REASON_REQUIRED', …)` (422).
- `publicMessage` обязателен для `REQUEST_CHANGES`, `REJECT`, `SUSPEND`, `RECHECK` → `DomainError.validation('MODERATION_MESSAGE_REQUIRED', …)` (422).
- Свой бренд модерировать нельзя: `DomainError.forbidden('OWN_SHOP_MODERATION', …)` (403).
- Оба новых кода (`MODERATION_REASON_REQUIRED`, `MODERATION_MESSAGE_REQUIRED`) внести в реестр `docs\API.md`.

### 3.3. Сервисы и API (`MOD\shops`)

1. `domain\shop.entity.ts`, `domain\shop.repository.ts`, `infrastructure\prisma-shop.repository.ts` (включая `ShopRow`, `toShop`): новые статусы (`ShopStatus`) и поле `returnPolicy` (плюс `CreateShopData`/`UpdateShopPatch`); методы `getApplication(shopId)`, `submitApplication(data)`, `listByStatus(status)`, `transition({ shopId, from, to, action, internalReason, publicMessage, actorUserId })`, `listModerationEvents(shopId)`. `transition` делает условный `updateMany` по `id` и `status` (`count === 0` → `INVALID_STATUS_TRANSITION`) и пишет событие в той же транзакции.
2. Создать `application\dto\brand-application.dto.ts`: `legalName` 2–200, `inn` — `z.string().regex(/^\d{10}$|^\d{12}$/)`, `contactPerson` 2–100, `contactEmail` email, `portfolioUrls` — массив `z.httpUrl()` до 10 (можно пустой), `productionDescription` 20–2000, `returnPolicy` 20–2000, `rightsConfirmed: z.literal(true)`. Те же ограничения продублировать в `updateShopSchema` для `returnPolicy` (`.optional().nullable()`), чтобы бренд мог поправить его в настройках.
3. Создать `application\shop-moderation.service.ts`:
   - `submit(ownerUserId, body)` — `getMyShop` (404 `SHOP_NOT_FOUND`), `nextShopStatus(shop.status, 'SUBMIT')`, upsert `BrandApplication` (`rightsConfirmedAt = now`, `submittedAt = now`, `reviewMessage = null`), `Shop.returnPolicy = body.returnPolicy`, `transition(...)` в одной транзакции; вернуть `{ status, application }`;
   - `getMyApplication(ownerUserId)` — `{ status, application: BrandApplication | null }` (обёртка обязательна: `null` в корне Nest отдаст 200 с пустым телом, а `apiRequest` вернёт `undefined`);
   - `queue(status?)` — список брендов для модерации (`PENDING_REVIEW` по умолчанию) с заявкой и владельцем;
   - `getForReview(adminUserId, shopId)` — бренд + заявка + история событий; `403 OWN_SHOP_MODERATION`, если `shop.ownerUserId === adminUserId`;
   - `decide(adminUserId, shopId, body)` — проверки из 3.2, `nextShopStatus`, `transition`, для `REQUEST_CHANGES`/`REJECT` записать `publicMessage` в `BrandApplication.reviewMessage`.
4. `presentation\shops.controller.ts`: `GET /shops/me/application`, `POST /shops/me/application` (`AuthGuard`). **Порядок важен:** статические маршруты (`me`, `me/application`, а в этапе 5 — `GET /shops`) объявлять **до** `@Get(':slug')`, иначе `:slug` перехватит их.
5. Создать `presentation\admin-shops.controller.ts` (`@UseGuards(AuthGuard, RolesGuard)`, `@Roles('ADMIN', 'MODERATOR')`): `GET /admin/shops?status=`, `GET /admin/shops/:id`, `POST /admin/shops/:id/decision` (body: `action`, `internalReason?`, `publicMessage?`). Зарегистрировать в `shops.module.ts`.
6. **Закрыть утечку:** создать `presentation\public-shop.ts` (`PublicShop`, `toPublicShop`). `GET /shops/:slug` возвращает только `id, slug, name, description, city, logoUrl, returnPolicy, shippingPriceMinor, pickupAvailable`. Применять **только в контроллере** (`toPublicShop(await this.shops.getShopBySlug(slug))`): `ShopsService.getShopBySlug` продолжает возвращать полный `Shop` — он нужен `catalog` (`ownerUserId` для сигнала VIEW, `city`, `logoUrl`, `shippingPriceMinor`, `pickupAvailable`) и `orders` (`contactPhone`, `pickupAddress`, `ownerUserId`, `shippingPriceMinor`). Экспортировать `PublicShop` и `toPublicShop` из `index.ts`.
7. `MOD\catalog\application\seller-catalog.service.ts`, `publishProduct`: сообщение `SHOP_NOT_ACTIVE` заменить на «Бренд ещё не прошёл проверку». Сама проверка (`shop.status !== 'ACTIVE'`) уже есть.

### 3.4. Web

1. `WEB\api\types.ts`: новые статусы `ShopStatus`, `PublicShop`, `BrandApplication`, `BrandDecisionInput`; `getShop` возвращает `PublicShop` (полный `Shop` остаётся для `/shops/me`, `ShopCreateForm`, `ShopSettingsForm`); `Shop` получает `returnPolicy: string | null`.
2. `WEB\features\seller\labels.ts`: «заявка не отправлена», «активен», «приостановлен», «закрыт», «на проверке», «нужны уточнения», «отклонён» (тип `Record<ShopStatus, string>` сам поймает пропуски).
3. Создать `WEB\features\seller\BrandApplicationForm.tsx` (react-hook-form + zod): поля `legalName`, `inn`, `contactPerson`, `contactEmail`, `portfolioUrls` (textarea, одна ссылка на строку), `productionDescription`, `returnPolicy`, чекбокс `rightsConfirmed` → в теле `rightsConfirmed: true`; ограничения зеркалят `brand-application.dto.ts`.
4. `SellerPage.tsx`: баннер по статусу с `reviewMessage` и объяснением процесса; форма при `DRAFT`, `CHANGES_REQUESTED`, `REJECTED`; запрос `GET /shops/me/application` (через `useMyApplication`).
5. Создать `WEB\features\admin\BrandQueuePage.tsx` и `BrandReviewPage.tsx` (заявка, причина, сообщение, кнопки решений, история); маршруты `/admin/brands`, `/admin/brands/:id` внутри `AdminLayout` + `RequireRole(['ADMIN', 'MODERATOR'])`.

### 3.5. Тесты и скрипты

1. `API\test\support\auth.ts`: добавить
   ```ts
   export async function approveShop(app: INestApplication, shopId: string): Promise<void> {
     await app.get(PrismaService).shop.update({ where: { id: shopId }, data: { status: 'ACTIVE' } });
   }
   ```
2. Вызвать `approveShop(app, shopId)` сразу после `POST /api/shops` в хелперах/фикстурах:
   - `test\e2e\cart.e2e-spec.ts:51` (`loginSeller`);
   - `test\e2e\cart-availability.e2e-spec.ts:139–150` (после создания магазина);
   - `test\e2e\catalog.e2e-spec.ts:57` (`loginSeller`);
   - `test\e2e\media.e2e-spec.ts:45` (`loginSeller`);
   - `test\e2e\orders.e2e-spec.ts:57–68` (`loginSeller`);
   - `test\e2e\orders-manual.e2e-spec.ts:86–97` (после создания магазина);
   - `test\integration\embeddings.integration-spec.ts:42` (после создания магазина);
   - `test\e2e\auth-shop.e2e-spec.ts` (см. п. 3).
   **Не требуют правок** (магазин создаётся через Prisma с `status: 'ACTIVE'`): `search.e2e-spec.ts:43`, `search.integration-spec.ts:49`, `recommendations.e2e-spec.ts:221`; `catalog-stock.integration-spec.ts` магазин вообще не создаёт.
3. `test\e2e\auth-shop.e2e-spec.ts`:
   - строка 152: ожидать `status: 'DRAFT'`;
   - тест «витрина по slug доступна без входа» (строка 161): до одобрения витрина даёт 404 — вызвать `approveShop(app, shopId)` перед этим тестом (id магазина сохранить из ответа на создание); `PATCH /api/shops/me` (строка 189) работает и для `DRAFT`, его менять не нужно.
4. `API\scripts\smoke-stage1.mjs`: проверка витрины (`GET /api/shops/{slug}` = 200, строка 105) без одобрения упадёт — одобрить магазин SQL-запросом перед этой проверкой (в скрипте уже есть `pg` и `cleanup()`).
5. `API\scripts\smoke-stage2.mjs`: одобрить бренд SQL-запросом (`UPDATE shops."Shop" SET status = 'ACTIVE' WHERE slug = $1`) перед публикацией товара.
6. `API\scripts\seed-demo.mjs`:
   - отказываться работать при `NODE_ENV=production` (проверка в начале `main()`);
   - создать `demo.admin@example.com`, `demo.moderator@example.com`, `demo.editor@example.com` (через `loginOrRegister`) и выдать роли `ADMIN`/`MODERATOR`/`EDITOR` через `pg` (как в `grant-role.mjs`); cookie перевыпускать не нужно — роли читаются из БД;
   - для каждого бренда: `const mine = await call('/shops/me')`; если `mine.body.status !== 'ACTIVE'` — `GET /shops/me/application`; если `application === null` — `POST /shops/me/application` с **демо**-данными (`inn: '7700000000'`, `portfolioUrls: ['https://example.com/portfolio']`, `rightsConfirmed: true`, осмысленные `productionDescription` и `returnPolicy` по 40–200 символов); затем отдельный админ-клиент (`createClient()` + `loginOrRegister(call, 'demo.admin@example.com')`) → `POST /admin/shops/{id}/decision { action: 'APPROVE' }`. Повторный запуск: магазин уже `ACTIVE` → заявку не трогаем (иначе `SUBMIT` из `ACTIVE` даст 412);
   - для брендов с пустым `returnPolicy` (старые данные): заполнить демо-текст через `PATCH /shops/me`.

**Проверка:** unit-тест всех переходов `nextShopStatus`. Новый `API\test\e2e\brand-approval.e2e-spec.ts`: до одобрения публикация даёт 412, после одобрения товар виден, после `SUSPEND` исчезает из каталога и поиска. В публичном ответе нет `ownerUserId`, `contactPhone`, `pickupAddress`. `npm run seed:demo` проходит дважды подряд.
Обязательно проверить typecheck: новые обязательные поля `Shop` (`returnPolicy`) ломают фикстуры с типом `Shop` — их нужно дополнить: `search.service.spec.ts:11`, `seller-catalog.service.spec.ts:15`, `cart.service.spec.ts:31` (`function shop`), `catalog.service.spec.ts:28` (`function shop`), `shops.service.spec.ts:10` (`makeShop`).

---

## Этап 4. Скрытие товаров модератором

1. `API\prisma\schema\catalog.prisma`: в `Product` поля `moderationHiddenAt DateTime?`, `moderationNote String?`; модель `ProductModerationEvent` (`id String @id @default(uuid(7))`, `productId String`, `action String`, `internalReason String?`, `publicMessage String?`, `actorUserId String`, `createdAt DateTime @default(now())`, `@@index([productId, createdAt])`, `@@schema("catalog")`, связь с `Product` `onDelete: Cascade`). Миграция `product_moderation`. Новых значений enum нет — ограничение из раздела 0 не применяется.
2. Учесть `moderationHiddenAt` **во всех пяти местах** (точные точки):
   - `MOD\catalog\infrastructure\prisma-product.repository.ts`, `listPublished`: в raw-SQL добавить `AND p."moderationHiddenAt" IS NULL` (рядом с `p."isHidden" = false`);
   - там же, `findSellableVariants` (Prisma `select`, не SQL): добавить `moderationHiddenAt: true` в `select.product` и `isProductAvailable: row.product.status === 'PUBLISHED' && !row.product.isHidden && row.product.moderationHiddenAt === null`;
   - `MOD\catalog\application\catalog.service.ts`, `getProduct`: условие `if (!product || product.status !== 'PUBLISHED' || product.isHidden || product.moderationHiddenAt !== null) throw …404`;
   - `MOD\catalog\application\product-search-snapshot.ts`: `isHidden: product.isHidden || product.moderationHiddenAt !== null`;
   - `API\scripts\search-rebuild.mjs`: добавить `p."moderationHiddenAt"` в `SELECT` (рядом с `p."isHidden"`) и в bind (строка ~152, вместо `row.isHidden`) передавать `row.isHidden || row.moderationHiddenAt !== null`.
3. Дополнить `MOD\catalog\domain\product.entity.ts` (`moderationHiddenAt: Date | null`, `moderationNote: string | null` в `Product`, тип `ProductModerationAction = 'HIDE' | 'RESTORE'`), `ProductRow`/`toProduct` и методы репозитория: `setModerationHidden(productId, hidden, { note, actorUserId, internalReason, publicMessage })` — изменение товара и запись события в одной транзакции; `listModerationEvents(productId)`; `listByShopIds(shopIds)` для админского списка. `publish()`/`setHidden()` поля модерации не трогают — повторная публикация брендом скрытый товар не возвращает (проверяется тестом). `ProductListItem`/`ProductCardResponse` (публичные) поля модерации не отдают — `moderationNote` видит только владелец в `/seller/products`.
4. Создать `MOD\catalog\application\product-moderation.service.ts`: `listByShop(shopId)`, `hide(actorUserId, productId, { internalReason, publicMessage })`, `restore(actorUserId, productId, { internalReason, publicMessage })`; проверка «товар не из своего бренда — 403 `OWN_SHOP_MODERATION`» по аналогии с этапом 3; после записи вызвать `CatalogService.refreshSearch([productId])`.
5. Создать `MOD\catalog\presentation\admin-products.controller.ts` (`@UseGuards(AuthGuard, RolesGuard)`, `@Roles('ADMIN', 'MODERATOR')`): `GET /admin/products?shopId=`, `POST /admin/products/:id/hide`, `POST /admin/products/:id/restore` (для `hide` обязателен `internalReason`, `publicMessage` — по правилам этапа 3). Зарегистрировать в `catalog.module.ts` и экспортировать `ProductModerationService` из `index.ts`.
6. Web: список товаров бренда с кнопками «Скрыть»/«Вернуть» и полем причины в `BrandReviewPage.tsx`; в `SellerProducts.tsx` метка «Скрыт модератором» и `moderationNote`; в тип `SellerProduct` (`WEB\api\types.ts`) добавить `moderationHiddenAt: string | null`, `moderationNote: string | null`.

**Проверка:** e2e: скрытый товар отсутствует в каталоге, карточке (404) и поиске, его нельзя добавить в корзину; повторная публикация брендом его не возвращает; `restore` возвращает.
Проверить typecheck: новые обязательные поля `Product` ломают фикстуры продуктов в `catalog.service.spec.ts` и `seller-catalog.service.spec.ts`.

---

## Этап 5. Пространства брендов

1. `API\prisma\schema\shops.prisma`: `story`, `specialization`, `productionInfo`, `productionTerms`, `websiteUrl`, `coverUrl`, `logoMediaId`, `coverMediaId` (все `String?`), `socialLinks String[] @default([])`. Миграция `brand_space`.
2. Медиа (**миграция не нужна**: `media.MediaUsage.ownerType` — колонка `String`, меняется только TS-тип):
   - `MOD\media\domain\media.entity.ts`: `MediaOwnerType = 'PRODUCT' | 'SHOP'`;
   - `MOD\media\application\media.service.ts`: добавить `syncShopMedia(ownerUserId, shopId, mediaIds)` (`assertAttachable`, затем `syncUsages(ownerUserId, 'SHOP', shopId, unique)` — метод репозитория уже принимает `ownerType`). Без этого воркер удалит файлы как осиротевшие.
3. `MOD\shops`:
   - расширить entity (`Shop`, `CreateShopData`, `UpdateShopPatch`), repository, `shop.dto.ts`, `toPublicShop`;
   - ссылки только через `z.httpUrl()` (`websiteUrl`, `socialLinks` — массив `z.httpUrl()`, до 10; `coverUrl` — `z.httpUrl()`);
   - `updateMyShop`: для переданных `logoMediaId`/`coverMediaId` — сначала `media.assertAttachable(ownerUserId, ids)`, затем `update`, после успеха `syncShopMedia(ownerUserId, shop.id, ids)` в `try/catch` с `logger.warn`; `logoUrl`/`coverUrl` заполнять из `media.getPublicUrls(ids)` (`full`);
   - `shops.module.ts`: импортировать `MediaModule`;
   - добавить `listPublicShops()` (только `ACTIVE` и не скрытые, сортировка по имени, `PublicShop[]`) и `GET /shops` — маршрут объявить **до** `@Get(':slug')`.
4. Web:
   - `ShopSettingsForm.tsx`: новые поля (`story`, `specialization`, `productionInfo`, `productionTerms`, `websiteUrl`, `socialLinks`, `returnPolicy`) и загрузка логотипа и обложки через `uploadImage` (по образцу `ImageUploader.tsx`, по одному файлу — без множественного выбора);
   - `ShopPage.tsx`: обложка, история, производство, условия, ссылки (`rel="noopener noreferrer"`); пустые блоки скрывать;
   - создать `WEB\features\shop\BrandsPage.tsx`, маршрут `/brands`, ссылка «Бренды» в шапке и подвале.
5. Условия до оплаты:
   - `MOD\catalog\presentation\catalog.controller.ts`: в `shop` карточки (`ProductCardResponse.shop`) добавить `returnPolicy`, `productionTerms`; в `WEB\api\types.ts` — те же поля в `ProductCard.shop`;
   - `MOD\cart\domain\cart.entity.ts`, `CartItemView`: `leadTimeDays: number | null`, `shopReturnPolicy: string | null`; заполнить в `cart.service.ts` (`leadTimeDays` — как в checkout: `variant.leadTimeDays ?? variant.productLeadTimeDays`; `shopReturnPolicy: shop?.returnPolicy ?? null`); обновить `cart.service.spec.ts`;
   - `ProductPage.tsx` и `CheckoutPage.tsx`: показать срок и условия. Если текста нет — «Бренд не указал условия возврата»;
   - **обязательно** обновить фикстуры `CartView`: `WEB\features\cart\CartPage.test.tsx` (все items, строки 50–92) и `WEB\features\orders\CheckoutPage.test.tsx` (строка 39 и далее) — поля обязательные, иначе typecheck упадёт.
6. Тексты: заменить «Мастерская/мастер/Автор» (когда это продавец) на «Бренд» с согласованием рода в `WEB` и в пользовательских сообщениях `DomainError` в `MOD`. Поиск: `git grep -n -E "[Мм]астер|[Аа]втор" -- apps/web/src apps/api/src`. «Авторский дизайн» и «авторизация» не менять. Единый словарь: «мастерская» → «бренд», «Авторам» → «Брендам», «Кабинет автора» → «Кабинет бренда», «Стать автором» → «Стать брендом». Проверенные места:
   - `WEB`: `app\AppLayout.tsx` (2 места «Авторам»), `features\profile\AccountNav.tsx` («Кабинет автора»), `features\profile\ProfilePage.tsx` (5 мест), `features\seller\SellerNav.tsx` (`aria-label="Кабинет автора"`), `features\seller\SellerPage.tsx` (4), `features\seller\ShopCreateForm.tsx` (4), `features\seller\ShopSettingsForm.tsx` (2), `features\shop\ShopPage.tsx` (2), `features\product\ProductPage.tsx` (1, заголовок «Мастерская»), `features\orders\CheckoutPage.tsx` (3), `features\orders\OrderListPage.tsx` (1), `features\orders\SellerOrdersPage.tsx` (1), комментарий в `styles.css:6`;
   - тесты, проверяющие эти строки: `features\profile\ProfilePage.test.tsx:117–119` (`Автор`, `Кабинет автора`), `features\orders\CheckoutPage.test.tsx` (текст «Один заказ на…»), `ProductGrid.test.tsx`, `CartPage.test.tsx`, `RecommendationsBlock.test.tsx`, `CatalogPage.test.tsx`, `HomePage.test.tsx`, `QuickAddButton.test.tsx` (данные-фикстуры «Мастерская Анны» в тестах можно не менять, но падающие проверки текстов поправить);
   - `MOD`: пользовательские сообщения `DomainError` — `seller-catalog.service.ts` (`SHOP_NOT_ACTIVE`, этап 3), `checkout.service.ts` («Мастерская недоступна», «Мастерская не из корзины», «Нельзя купить у своей мастерской»), `orders\application\order.service.ts`, `shops.service.ts` («Мастерская не найдена», «Мастерская уже создана», «Мастерская не создана»). **Коды ошибок не менять.**
7. `ShopCreateForm.tsx`: префикс `/shops/` вместо `/api/shops/`; убрать «роль SELLER».

**Проверка:** e2e: логотип получает `MediaUsage`, `DELETE /api/media/:id` даёт `409 MEDIA_IN_USE`. `git grep -n "астерск" -- apps/web/src` не находит интерфейсных текстов (кроме тестовых данных).

---

## Этап 6. Шесть категорий

`API\scripts\seed-categories.mjs`, новое дерево `TREE` (slug существующих категорий сохранить):

| Корень | Название | Дочерние |
|---|---|---|
| `odezhda` | Одежда | `futbolki-i-hudi`, `svitshoty`, `golovnye-ubory`, `nosti-i-perchatki`, `obuv` (новая) |
| `aksessuary` | Аксессуары | `sumki`, `ukrasheniya` (с `sergi`, `kolca`, `chokery-i-cepochki`), `aksessuary-dlya-gadzhetov`, `parfyumeriya` |
| `dom` | Дом и объекты | `svechi`, `keramika`, `tekstil` (с `pledy`, `podushki`), `lampy`, `rabochee-prostranstvo`, `kancelariya` (с `stikery`, `ruchki-i-zakladki`), `eko-tovary` |
| `art-print` (новая) | Искусство и печать | `postery`, `grafika` (новая), `fotografiya` (новая), `ziny` |
| `kollektsionnoe` | Коллекционное | `limited-dropy`, `figurki`, `znachki-i-nashivki`, `stikerpaki`, `vinil` |
| `personalizaciya` | Кастом и персонализация | `chehly`, `bloknoty`, `kruzhki-i-butylki`, `podarochnye-nabory` |

1. Из списка `OBSOLETE` **удалить** `aksessuary`, добавить `{ slug: 'povsednevnost', fallbackSlug: 'dom' }`.
2. При удалении категории в блоке `OBSOLETE` удалять и строку проекции: `DELETE FROM "search"."SearchCategory" WHERE "slug" = $1` (сейчас удаляется только `catalog."Category"`). Порядок в скрипте уже правильный: сначала upsert + переназначение `parentId` всех категорий дерева, потом `OBSOLETE`, поэтому к моменту удаления у `povsednevnost` детей не остаётся, а прямые товары уезжают в `dom`.
3. Web:
   - `WEB\app\AppLayout.tsx`: `FALLBACK_NAV` — 6 корней из таблицы (slug + название);
   - `WEB\features\catalog\categories.ts`: `SHORT_CATEGORY_NAMES` привести к названиям стратегии — `odezhda: 'Одежда'`, `aksessuary: 'Аксессуары'`, `dom: 'Дом и объекты'`, `art-print: 'Искусство и печать'`, `kollektsionnoe: 'Коллекционное'`, `personalizaciya: 'Кастом и персонализация'`; `povsednevnost` убрать;
   - `WEB\features\home\categoryCovers.ts`: убрать `povsednevnost`. Файлов для `aksessuary` и `art-print` в `WEB\public\design\categories` **нет** (там только 5 старых) — новые ключи не добавлять, `CategoryStrip` сам упадёт на обложку первого товара (`curatedCategoryCover` → `null`); файлы не выдумывать;
   - `WEB\features\catalog\categories.test.ts`: переписать под 6 корней.
4. `WEB\features\home\CategoryStrip.tsx`: в константе `TILE_GRID` `lg:grid-cols-6` заменить на `lg:grid-cols-7`, скелетон `count={7}`.
5. Выполнить `npm run seed:categories`, затем `npm run search:rebuild`. Второй скрипт ставит пересчёт векторов всех товаров: это платные запросы к AITunnel — выполнять в конце этапа.

**Проверка:** `GET /api/categories` отдаёт ровно 6 корней; повторный сид ничего не меняет; число товаров в базе не изменилось.

---

## Этап 7. Редакционные подборки

1. `API\prisma\schema\base.prisma`: добавить схему `editorial` в `schemas`.
2. Создать `API\prisma\schema\editorial.prisma`:
   - `Collection`: `id`, `slug @unique`, `title`, `description`, `status DRAFT|PUBLISHED`, `isSponsored @default(false)`, `position`, `publishedAt?`, `createdByUserId`, даты;
   - `CollectionItem`: `@@id([collectionId, productId])`, `position`, cascade;
   - миграция `editorial_collections`.
3. В `catalog`:
   - `ProductRepository.listPublishedByIds(ids: readonly string[], shopIds: readonly string[]): Promise<ProductListRow[]>` — тот же shape строки, что у `listPublished` (с `categorySlug`/`categoryName`), условия: `status = 'PUBLISHED'`, `isHidden = false`, `moderationHiddenAt IS NULL`, `publishedAt IS NOT NULL`, `shopId IN (shopIds)`;
   - `CatalogService.getListItemsByIds(ids: readonly string[]): Promise<ProductListItem[]>`: `shopIds = await this.shops.listActiveShopIds()`, сохраняет порядок `ids`, отбрасывает невидимое;
   - маппинг из `listProducts` вынести в приватный метод `toListItems(rows)` (используют оба метода).
   - Метод `getListItemsByIds` затем переиспользуют этап 8 (избранное/лента) и этап 9 (проверка видимости товара) — не менять его сигнатуру.
4. Создать `MOD\editorial` (`domain`, `application`, `infrastructure`, `presentation`, `index.ts`, `editorial.module.ts`), импорт `CatalogModule`, регистрация в `API\src\app.module.ts`.
5. API:
   - публичные: `GET /collections`, `GET /collections/:slug` (только опубликованные);
   - `ADMIN`, `EDITOR`: `GET|POST /admin/collections`, `PATCH /admin/collections/:id`, `PUT /admin/collections/:id/items` (до 24), `POST …/publish`, `POST …/unpublish`.
6. Web:
   - `WEB\api\collections.ts`, `WEB\features\selects\SelectsPage.tsx` и `CollectionPage.tsx`, маршруты `/selects`, `/selects/:slug`;
   - `WEB\features\admin\CollectionsPage.tsx`: создание, поиск товаров через `useSearchProducts` (уже есть в `features\search\queries.ts`), порядок, публикация; вкладка «Подборки» в `AdminLayout` только для `ADMIN`/`EDITOR`;
   - `PromoBanners.tsx`: «ARTIMA SELECTS» ведёт на реальные подборки; без них баннер скрыт (`PromoBanners.tsx` импортирует `COLLECTION_TAGS` из `CollectionChips.tsx` — экспорт сохранить);
   - `CollectionChips.tsx:18`: подпись «Коллекции» заменить на «Метки» (это единственное место, тесты её не проверяют);
   - при `isSponsored` метка «Партнёрский материал».
7. `seed-demo.mjs`: 3 демо-подборки (идемпотентно по slug).

**Проверка:** e2e: редактор публикует; модератор получает 403; скрытый товар выпадает из подборки; черновик подборки даёт 404.

---

## Этап 8. Избранное и подписки

1. Добавить схему `community` в `API\prisma\schema\base.prisma`. Создать `API\prisma\schema\community.prisma`:
   - `Favorite` (`@@id([userId, productId])`, `createdAt`);
   - `BrandFollow` (`@@id([userId, shopId])`, `createdAt`);
   - миграция `community`.
2. Создать `MOD\community` (импорт `CatalogModule`, `ShopsModule`), зарегистрировать в `API\src\app.module.ts`.
3. API под `AuthGuard`, пользователь только из `principal`:
   - `GET /me/favorites`, `PUT|DELETE /me/favorites/:productId`;
   - `GET /me/follows` (`{ shops: PublicShop[], newProducts }`), `PUT|DELETE /me/follows/:shopId`;
   - `PUT` и `DELETE` идемпотентны; невидимый товар или бренд — 404.
4. В `CatalogService` добавить `listNewestByShops(shopIds: readonly string[], limit: number): Promise<ProductListItem[]>`; для него нужен новый метод `ProductRepository` (например, `listNewestPublishedByShopIds(shopIds, limit): Promise<ProductListRow[]>`) — `ORDER BY publishedAt DESC` с теми же условиями видимости, что `listPublished` (включая `moderationHiddenAt IS NULL` из этапа 4), затем `toListItems`. В `shops` использовать существующий `findByIds` с фильтром видимости (`ACTIVE && !isHidden`); `PublicShop` берётся из `toPublicShop`.
5. Web:
   - `WEB\api\community.ts`, `WEB\features\community\queries.ts`, `FavoriteButton.tsx`, `FollowButton.tsx`;
   - сердечко в `ProductTile.tsx` (вне `Link`) и на `ProductPage.tsx`; подписка на `ShopPage.tsx` (id бренда есть в `PublicShop`);
   - страницы `/favorites` и `/following`, ссылки в `AccountNav.tsx`;
   - гостя отправлять на `/login`.
   - **`ProductTile.tsx`:** у `li` добавить `relative`; `FavoriteButton` рендерить **соседом** `Link` (не внутри), стили `absolute right-2 top-2 z-10`, иначе клик по сердечку уйдёт на карточку товара.
6. В тестах, рендерящих плитку, добавить мок API избранного: `ProductGrid.test.tsx`, `CatalogPage.test.tsx`, `HomePage.test.tsx`, `RecommendationsBlock.test.tsx` (проверено grep: других тестов с `ProductGrid`/`ProductTile` нет).

**Проверка:** e2e: повторный `PUT` не создаёт дубль; пользователи не видят чужие списки; в ленте только видимые товары подписанных брендов.

---

## Этап 9. Отзывы

1. Добавить схему `reviews` в `base.prisma`. Создать `API\prisma\schema\reviews.prisma`:
   - enum `ReviewStatus { VISIBLE HIDDEN }` (`@@schema("reviews")`);
   - `Review`: `id String @id @default(uuid(7))`, `productId`, `shopId`, `authorUserId`, `orderId`, `authorName`, `rating Int`, `text String?`, `status ReviewStatus @default(VISIBLE)`, `createdAt`, `updatedAt`; `@@unique([authorUserId, productId])`, `@@index([productId, status, createdAt])`, `@@schema("reviews")`;
   - `ReviewModerationEvent`: `id`, `reviewId` (+ `@relation` `onDelete: Cascade`), `action`, `internalReason?`, `publicMessage?`, `actorUserId`, `createdAt`, `@@index([reviewId, createdAt])`;
   - миграция `reviews`: вручную добавить `ALTER TABLE "reviews"."Review" ADD CONSTRAINT "Review_rating_chk" CHECK ("rating" BETWEEN 1 AND 5);`.
2. `MOD\orders`: `OrderRepository.findCompletedPurchase(buyerUserId: string, productId: string): Promise<{ orderId: string; shopId: string } | null>` (SQL/Prisma по `orders."Order"` + `OrderItem`: `status = 'COMPLETED'`, `buyerUserId`, `productId`, `ORDER BY "completedAt" DESC NULLS LAST, "createdAt" DESC LIMIT 1`) и одноимённый метод `OrderService`.
3. Создать `MOD\reviews` (импорт `OrdersModule`, `UsersModule`, `CatalogModule`), зарегистрировать в `app.module.ts`.
4. API:
   - `GET /products/:productId/reviews`: `{ items, count, average }`, без `authorUserId` и `orderId`; товар проверять через `CatalogService.getListItemsByIds([productId])` — пусто → `404 PRODUCT_NOT_FOUND` (скрытый/снятый товар отзывов не показывает);
   - `GET /products/:productId/reviews/eligibility` → `{ canReview: boolean }` (нужен вход; без входа — `{ canReview: false }` или `401` — выбрать одно и зафиксировать в `docs\API.md`); `PUT /products/:productId/reviews` (`rating` 1–5, `text` до 2000). Без покупки — `403 PURCHASE_REQUIRED`;
   - `POST /admin/reviews/:id/hide|restore` (`ADMIN`, `MODERATOR`, `internalReason` обязателен, `publicMessage` — по правилам этапа 3);
   - правка отзыва не снимает статус `HIDDEN`.
5. `authorName`: первая буква `displayName` (из `UsersService.getProfile`, по умолчанию это local-part email — `identity/domain/display-name.ts`) в верхнем регистре (`toLocaleUpperCase('ru-RU')`) + точка. Пример: `anna.petrova@example.com` → `A.`.
6. Web: `WEB\api\reviews.ts`, `WEB\features\reviews\ReviewsBlock.tsx` на `ProductPage.tsx` с состояниями загрузки, ошибки и пустого списка; кнопка скрытия для модератора.

**Проверка:** e2e: до `COMPLETED` отзыв запрещён, после разрешён; повтор обновляет запись; скрытый не входит в среднюю оценку.

---

## Этап 10. Документация и приёмка

1. `API\test\global-setup.ts`: в `TRUNCATE` добавить (на этапе появления каждой) таблицы:
   `"identity"."RoleChangeEvent"`, `"shops"."BrandApplication"`, `"shops"."ShopModerationEvent"`, `"catalog"."ProductModerationEvent"`, `"editorial"."CollectionItem"`, `"editorial"."Collection"`, `"community"."Favorite"`, `"community"."BrandFollow"`, `"reviews"."Review"`, `"reviews"."ReviewModerationEvent"` — всё в один `TRUNCATE` (порядок не важен).
2. Обновить в `ROOT\docs`: `API.md` (маршруты и коды ошибок), `ARCHITECTURE.md` (модули и зависимости), `DATA-MODEL.md`, `SECURITY.md`, `DEMO.md`, `ROADMAP.md`; а также `ROOT\README.md` и `ROOT\apps\web\README.md`.
   - Новые коды ошибок для реестра `docs\API.md`: `UNPAID_ORDER_EXISTS` (409), `CANNOT_REVOKE_OWN_ADMIN` (409), `MODERATION_REASON_REQUIRED` (422), `MODERATION_MESSAGE_REQUIRED` (422), `OWN_SHOP_MODERATION` (403), `PURCHASE_REQUIRED` (403), `PRODUCT_NOT_FOUND` (404, уже есть), `SHOP_NOT_ACTIVE` (412, уже есть), `INVALID_STATUS_TRANSITION` (412, уже есть — расширить описанием);
   - новые маршруты: `/admin/staff`, `/admin/shops`, `/admin/shops/:id`, `/admin/shops/:id/decision`, `/admin/products`, `/admin/products/:id/hide|restore`, `/admin/collections*`, `/admin/reviews/:id/hide|restore`, `/shops`, `/shops/me/application`, `/collections`, `/collections/:slug`, `/me/favorites*`, `/me/follows*`, `/products/:productId/reviews`, `/products/:productId/reviews/eligibility`;
   - `docs\DEMO.md`: новые демо-аккаунты `demo.admin@example.com` (ADMIN), `demo.moderator@example.com` (MODERATOR), `demo.editor@example.com` (EDITOR) с тем же паролем `demo-password-123`; сценарий «заявка бренда → одобрение в админке».
3. Ручной прогон (после `npm run seed:categories`, `npm run seed:demo`, `npm run dev`):
   - новый бренд: заявка → уточнения → повтор → одобрение → товар;
   - покупатель: избранное → корзина из двух брендов → две оплаты подряд;
   - бренд отправляет → покупатель подтверждает → оставляет отзыв;
   - редактор публикует подборку;
   - модератор скрывает товар.
4. Проверить на ширине 375 px и с клавиатуры: админку, формы, миниатюры, сердечки.

**Критерий готовности:** `npm run check:all` и обе сборки зелёные, ручной прогон пройден.

---

## Вне этого плана

- **ARTIMA AI.** Стратегия относит его к предзапускным функциям: к нему нужно вернуться до настоящего запуска.
- **Реальные платежи, выплаты, возвраты и споры.** Следующий этап после демо: нужны договор с провайдером и юрист.
- **Жалобы и апелляции** (правило 9 стратегии). Сейчас есть только повторная подача заявки. Нужно до настоящих продаж.
- **Персональные данные.** Перед приёмом настоящих заявок (ИНН, контакты) нужны политика обработки и согласие. Вопрос к юристу.
- Письма и восстановление пароля, Journal, фильтры по категориям, другие языки и валюты, Open Requests.

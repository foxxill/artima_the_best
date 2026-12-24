# «Демо v2» · Этап 6 — Админка: заказы (read-only)

**Дата:** 2026-12-24. **Статус:** закрыт по коду и автоматическим проверкам.
**План:** [`docs/product/demo-v2-plan.md`](../../product/demo-v2-plan.md), раздел «Этап 6».

## Что сделано

1. **API `/api/admin/orders` (`MOD orders`, только `ADMIN`).** Новый `AdminOrdersController`:
   - `GET /api/admin/orders?q=&status=&shopId=&buyerUserId=&cursor=&limit=` — поиск по
     подстроке номера (`q`, регистронезависимо), фильтры статуса, бренда и покупателя,
     keyset-курсор `(createdAt, id)`, ответ `{ items, nextCursor }`; `limit` 20 / максимум 50;
   - `GET /api/admin/orders/:id` — `OrderDetails` (позиции, история, доставка, трек, снимок
     контактов); неизвестный заказ — `404 ORDER_NOT_FOUND`.
2. **Сводка списка.** `AdminOrderSummary`: `id`, `number`, `status`, `totalMinor`, `shopId`,
   `buyerUserId`, `buyerContacts` (снимок `{ name, phone }`), `createdAt`, `paidAt`, `shippedAt`,
   `completedAt`. Email покупателя в схеме `orders` не хранится и не подтягивается; битый JSONB
   контактов превращается в `null` (`parseBuyerContacts`), а не роняет список.
3. **Подпись бренда.** `shopName`/`shopSlug` добавляются в `AdminOrderService` одним пакетным
   запросом `ShopsService.getShopsByIds` на страницу (межмодульная зависимость `orders → shops`
   уже была; новых модульных рёбер нет).
4. **Только чтение.** Мутаций статусов, отмены, возвратов и оплаты из админки нет; новых кодов
   ошибок тоже (используются `ORDER_NOT_FOUND`, `INVALID_CURSOR`, `VALIDATION_ERROR`,
   `ROLE_REQUIRED`). Доступ только `ADMIN`; `MODERATOR`/`SELLER`/`BUYER` получают `403`.
5. **Домен и репозиторий.** `ORDER_STATUSES` как const-кортеж (из него выведен `OrderStatus`);
   новые типы `AdminOrderSummary`, `AdminOrderCursor`, `AdminOrderListQuery`; новый
   `domain/order-cursor.ts` (`v1|createdAt|id`, как в `account-cursor`); в
   `OrderRepository`/`PrismaOrderRepository` — `listForAdmin` (фильтры, keyset,
   `take: limit + 1`, select без позиций и истории).
6. **Web API.** `api/admin.ts`: `listAdminOrders`, `getAdminOrder`; типы
   `AdminOrderSummary = Pick<Order, ...> & { shopName, shopSlug }`, `AdminOrderList`,
   `AdminOrderListQuery` в `api/types.ts` (поля `Order` не дублируются, детали — полный `Order`).
7. **Web: раздел «Заказы».** Новый `features/admin/AdminOrdersPage.tsx`:
   - фильтры: номер, статус, бренд (select из активных брендов через `listBrandQueue('ACTIVE')`),
     покупатель из query-параметра `buyerUserId` с чипом и кнопкой снятия;
   - список: номер, `OrderStatusBadge`, сумма, покупатель, ссылка на бренд, дата, «Открыть»;
     `useInfiniteQuery` + «Показать ещё»;
   - карточка: позиции с обложками, суммы (товары/доставка/итог/комиссия/выплата), доставка,
     трек, причина отмены, история статусов с актором, ссылки на бренд и покупателей; имя
     бренда — через существующий `getBrandReview(shopId)` с fallback на `shopId`; пометка
     «режим чтения».
8. **Навигация и связка разделов.** Вкладка «Заказы» в `AdminLayout` (только `ADMIN`), маршрут
   `/admin/orders` под `RequireRole ['ADMIN']`; в карточке покупателя (`BuyersPage`) добавлена
   ссылка «Заказы покупателя →» на `/admin/orders?buyerUserId=<id>` (закрыт TODO этапа 5).
9. **Тесты.**
   - API unit: `domain/order-cursor.spec.ts` (2) и `application/admin-order.service.spec.ts` (7:
     фильтры и курсор, обогащение брендов, пустая страница без запроса брендов, декод курсора,
     `422 INVALID_CURSOR`, карточка, `404 ORDER_NOT_FOUND`, проброс ошибки репозитория);
   - API e2e: `test/e2e/admin-orders.e2e-spec.ts` (7: роли `401`/`403 ROLE_REQUIRED`/ADMIN `200`
     для списка и карточки, сводка с `shopName`/`buyerContacts` без `items`/`history`/`email`,
     фильтры `status`/`shopId`/`buyerUserId` и поиск `q` по полному и частичному номеру,
     keyset-пагинация, валидация `status`/`limit`/`cursor`, карточка с позициями, историей,
     треком и отменой, `404`);
   - web: `api/admin.test.ts` (+2 → 6), новый `features/admin/AdminOrdersPage.test.tsx` (7:
     список, фильтры, `buyerUserId` из URL, пагинация, карточка с историей/ссылками/режимом
     чтения, пусто, ошибка), `BuyersPage.test.tsx` (+проверка ссылки на заказы).
10. **Документация.** `docs/API.md` (раздел «Заказы (read-only)»), `docs/ARCHITECTURE.md`
    (§3 и §10: админка покрывает заказы в режиме чтения), `docs/SECURITY.md` (PII в админке
    заказов: только `ADMIN`, read-only, email в `orders` нет), `docs/DEMO.md` (§4.11, §4.8, §7),
    `apps/web/README.md`, `docs/product/demo-v2-plan.md` (§6.1/§6.2 уточнены под реализацию,
    статус этапа 6), `docs/history/dev_stages/README.md`.

## Файлы

Созданы:
- `apps/api/src/modules/orders/domain/order-cursor.ts`, `order-cursor.spec.ts`
- `apps/api/src/modules/orders/application/dto/admin-orders.dto.ts`
- `apps/api/src/modules/orders/application/admin-order.service.ts`, `admin-order.service.spec.ts`
- `apps/api/src/modules/orders/presentation/admin-orders.controller.ts`
- `apps/api/test/e2e/admin-orders.e2e-spec.ts`
- `apps/web/src/features/admin/AdminOrdersPage.tsx`, `AdminOrdersPage.test.tsx`
- `docs/history/dev_stages/demo-v2-stage6.md` (этот отчёт)

Изменены (API):
- `modules/orders/domain/order.entity.ts` (`ORDER_STATUSES`, `AdminOrderSummary`, `AdminOrderCursor`, `AdminOrderListQuery`)
- `modules/orders/domain/order.repository.ts`, `modules/orders/infrastructure/prisma-order.repository.ts`
- `modules/orders/orders.module.ts`, `modules/orders/index.ts`

Изменены (web):
- `api/types.ts`, `api/admin.ts`, `api/admin.test.ts`
- `features/admin/AdminLayout.tsx`, `features/admin/BuyersPage.tsx`, `features/admin/BuyersPage.test.tsx`
- `app/App.tsx`

Документация: `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/DEMO.md`,
`apps/web/README.md`, `docs/product/demo-v2-plan.md`, `docs/history/dev_stages/README.md`.

## Решения

- **`q` — поиск по номеру заказа.** В §6.1 плана параметра не было, но §6.3 требует «найти
  заказ по номеру»; добавлен `q` (подстрока номера, регистронезависимо, ≤40). План обновлён.
- **`shopName`/`shopSlug` в сводке.** Один пакетный запрос `ShopsService.getShopsByIds` на
  страницу вместо N+1 из веба; новая межмодульная зависимость не появилась (`orders → shops`
  уже есть), схема `orders` не менялась.
- **Только `ADMIN`.** В отличие от покупателей (чтение доступно `MODERATOR`), заказы содержат
  контакты, адрес и суммы — доступ только администратору, как в §6.1.
- **Read-only.** Никаких POST/PATCH/DELETE: статусы, оплата, отмена и возвраты остаются в
  существующих buyer/seller-маршрутах; в карточке явная пометка «режим чтения».
- **Позиции и история — только в карточке.** Список использует `select` без `items/history`
  и `take: limit + 1` для keyset-пагинации; детали — существующий `findById`.
- **Устойчивость к битому снимку.** `buyerContacts` парсится из JSONB (`parseBuyerContacts`):
  неполная форма → `null`, список не падает.
- **Детали `Order` не дублируются.** Web переиспользует `Order` для карточки и `Pick<Order, …>`
  для сводки; статусы — существующий `OrderStatusBadge`/`ORDER_STATUS_LABEL`; сумма —
  `formatMinor`.
- **Имя бренда в карточке** берётся из существующего `getBrandReview(shopId)` (доступен
  `ADMIN`/`MODERATOR`), при ошибке — fallback на `shopId`; ссылка ведёт на `/admin/brands/:id`.
- **Ссылки между разделами.** Из карточки покупателя — «Заказы покупателя →» на
  `/admin/orders?buyerUserId=<id>`; из заказа — на `/admin/buyers` (без deep-link: API
  покупателей ищет по email, а `orders` знает только `buyerUserId`).
- **Фильтр бренда** — select из активных брендов (`listBrandQueue('ACTIVE')`); заказы брендов
  в других статусах видны в списке и карточке, но не предлагаются в фильтре.
- **Миграция не нужна:** использованы существующие таблицы `orders.Order`,
  `OrderItem`, `OrderStatusHistory`, `Checkout`.

## Проверки

- `npm run check:all` — **exit 0** (API: eslint → depcruise (350 модулей, 959 зависимостей,
  нарушений нет) → typecheck → unit 53 файла / 363 теста → e2e 27 файлов / 176 тестов; web:
  eslint → tsc → vitest 42 файла / 163 теста).
- `npm run api:build` — exit 0; `npm run web:build` — exit 0 (предупреждение Vite о чанке >
  500 kB — существующее ограничение сборки).
- Точечно: `npm run test:unit -w art-shop-backend -- src/modules/orders` (3 файла / 11 тестов),
  `npm run test:e2e -w art-shop-backend -- test/e2e/admin-orders.e2e-spec.ts` (7/7),
  `npm run test -w art-shop-web -- src/features/admin/AdminOrdersPage.test.tsx
  src/features/admin/BuyersPage.test.tsx src/api/admin.test.ts` (3 файла / 23 теста).

## Ограничения и риски

- ручной браузерный сценарий `docs/DEMO.md` §4.11 (поиск по номеру → карточка → бренд и
  покупатель) не выполнялся — нужен живой стенд; ручные прогоны §4.9–§4.10 и этапов 1–4
  также не закрыты;
- фильтр бренда предлагает только `ACTIVE`-бренды через `GET /api/admin/shops?status=ACTIVE`
  (внутри — N+1 по email владельцев; на демо-объёмах приемлемо); заказы брендов в других
  статусах видны в списке/карточке, но выбрать их в фильтре нельзя;
- ссылка на покупателя из заказа ведёт в общий список `/admin/buyers` (deep-link на карточку
  потребовал бы фильтра по `buyerUserId` в identity-API); обратная ссылка «Заказы покупателя →»
  работает через `buyerUserId` и открывает отфильтрованный список заказов;
- поиск `q` — `contains` по `Order.number` без trigram-индекса (как и поиск по email в
  покупателях): на демо-объёмах seq scan, при росте базы понадобится индекс;
- мутаций статусов, оплаты, отмены и возвратов из админки нет — по плану это вне цикла;
- комиссия и выплата бренду видны только `ADMIN` (раздел и API закрыты ролью);
- аудит просмотра заказов (кто открывал PII) не ведётся — `AccountStatusEvent`/аудит доступа
  остаются в следующем цикле.

## Следующий шаг

Этап 7 — «Харденинг закрытого стенда и приёмка» (`docs/product/demo-v2-plan.md`, раздел
«Этап 7»): security headers без новых зависимостей, канон оплаты для стенда, финальный прогон,
ручная приёмка по `docs/DEMO.md` и итоговый отчёт.
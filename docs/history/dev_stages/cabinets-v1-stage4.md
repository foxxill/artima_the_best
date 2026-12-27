# «Кабинеты v1» — этап 4: уведомления v1 (лента и настройки)

**Дата:** 2026-12-27.
**План:** [`docs/product/cabinets-v1-plan.md`](../../product/cabinets-v1-plan.md), этап 4;
ADR [`0004`](../../decisions/0004-notifications-and-analytics.md).
**Статус:** закрыт полностью — миграция `20261227130000_notifications` применена, e2e зелёный.

## 1. Что сделано

- схема `notifications`: `NotificationSetting` (`userId @id` без FK, четыре переключателя,
  `lastSeenAt`); `"notifications"` добавлена в `datasource.schemas`; миграция
  `20261227130000_notifications` + индекс `catalog.StockMovement([createdAt])`;
- порты владельцев (только публичные `index.ts`):
  - `catalog`: `StockRepository.listManualRestocks` + `CatalogService.listRestockedProducts`
    (видимость товара и бренда тем же путём, что у витрины; один товар — одно событие);
  - `community`: `CommunityRepository.listFollows` + `CommunityService.listFollowedShops`
    (дата подписки и фильтр видимых брендов);
  - `orders`: `OrderRepository.listBuyerHistorySince`/`listShopPaymentsSince` +
    `OrderService.listBuyerOrderEvents`/`listShopOrderEvents` (без мастерской — пусто);
- модуль `notifications`: типы событий, порт настроек, prisma-репозиторий, `NotificationService`
  (окно 30 дней, лимит 30, `createdAt DESC`, `unseenCount`, фильтр по настройкам до чтения
  чужих портов), zod-DTO, `MeNotificationsController`
  (`GET /api/me/notifications`, `POST /api/me/notifications/seen`,
  `PATCH /api/me/notifications/preferences`), регистрация в `app.module.ts`;
- web: `api/notifications.ts` + типы, `features/notifications/queries.ts`, колокольчик со
  счётчиком в `AppLayout` (+`BellIcon`), страница `/account/notifications` и вкладка
  «Уведомления» в `AccountLayout`, ссылка «Новых событий: N» в шапке `SellerPage`;
- тесты: unit `notification.service.spec.ts` (10), unit-дополнения в `catalog.service.spec.ts`
  (3) и `community.service.spec.ts` (2), e2e `notifications.e2e-spec.ts` (5), web
  `NotificationsPage.test.tsx` (4);
- документация: `docs/API.md` (раздел «Уведомления»), `docs/DATA-MODEL.md`,
  `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `apps/web/README.md`, уточнение ADR-0004.

## 2. Файлы

Созданы:

- `apps/api/prisma/schema/notifications.prisma`,
  `apps/api/prisma/migrations/20261227130000_notifications/migration.sql`;
- `apps/api/src/modules/notifications/**` (`domain`, `infrastructure`, `application` (+ spec,
  DTO), `presentation/me-notifications.controller.ts`, `notifications.module.ts`, `index.ts`);
- `apps/api/test/e2e/notifications.e2e-spec.ts`;
- `apps/web/src/api/notifications.ts`, `apps/web/src/features/notifications/queries.ts`,
  `apps/web/src/features/account/NotificationsPage.tsx` + `.test.tsx`.

Изменены:

- `apps/api/prisma/schema/base.prisma`, `apps/api/prisma/schema/catalog.prisma`;
- `apps/api/src/modules/catalog/{domain/stock.repository.ts,application/catalog.service.ts,index.ts,infrastructure/prisma-stock.repository.ts,application/catalog.service.spec.ts}`;
- `apps/api/src/modules/community/{domain/community.repository.ts,application/community.service.ts,index.ts,infrastructure/prisma-community.repository.ts,application/community.service.spec.ts}`;
- `apps/api/src/modules/orders/{domain/order.repository.ts,application/order.service.ts,index.ts,infrastructure/prisma-order.repository.ts}`;
- `apps/api/src/app.module.ts`;
- `apps/web/src/api/types.ts`, `apps/web/src/app/{App.tsx,AppLayout.tsx}`,
  `apps/web/src/features/account/AccountLayout.tsx`, `apps/web/src/features/seller/SellerPage.tsx`,
  `apps/web/src/ui/icons.tsx`;
- `docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY.md`,
  `docs/decisions/0004-notifications-and-analytics.md`, `apps/web/README.md`.

## 3. Решения

- **`backInStock` — только `MANUAL_ADJUSTMENT` с `delta > 0`.** `ORDER_CANCELLED` (+остаток)
  исключён: отмена чужого заказа не «вернула товар в наличие» (уточнение ADR-0004, закреплено
  e2e-сценарием через обычный заказ и ручное пополнение).
- **Выключенный тип не читает порты.** Настройки не только фильтруют выдачу, но и экономят
  запросы: `Promise.all` собирает только включённые ветки.
- **`GET` не двигает `lastSeenAt`.** Счётчик обнуляет отдельный `POST /seen`; иначе колокольчик
  гас бы при любом обновлении страницы.
- **`unseenCount` считается по уже срезанной ленте** (до 30 событий): «прочитано по каждому»
  не хранится, это задокументировано в API и ADR.
- **`newOrder` без мастерской — не ошибка:** порт `orders` возвращает пустой список, лента
  покупателя от этого не зависит.
- **`newProduct` отсекает товары, опубликованные до подписки** (`publishedAt > followedAt`),
  поэтому лента не «взрывается» старыми товарами при первой подписке.

## 4. Проверки

Выполнено (зелёное):

- `npm run migrate:deploy -w art-shop-backend` — применена `20261227130000_notifications`;
- e2e `notifications.e2e-spec.ts` — 5 сценариев: гость `401`, новинка после подписки, статус
  заказа (`SHIPPED`), возврат в наличие только по избранному, `POST /seen`, скрытие типа
  настройкой, `newOrder` у бренда;
- unit API: `notification.service` 10 тестов, `catalog.service` +3, `community.service` +2;
- web: `NotificationsPage` 4 теста; полный набор — 53 файла / 207 тестов.

## 5. Ограничения

- Лента считается на чтении: до четырёх запросов к портам на открытие (включённые типы).
  Для демо-объёма приемлемо, при росте — материализация (см. ADR-0004 «Когда пересмотреть»).
- «Прочитано» — одна отметка `lastSeenAt`: включение выключенного типа снова показывает старые
  события как непрочитанные.
- `backInStock` — эвристика: дата добавления в избранное не сравнивается с пополнением.
- Писем и push нет; `newOrder` приходит в ту же ленту, что и покупательские события.

## 6. Следующий шаг

Этап 5 — аналитика магазина: модуль `analytics` без своей схемы, порты
`catalog.listShopProductsBrief`, `community.getFavoriteStats`, `orders.getShopSalesStats`,
`search.getInteractionStats`, страница `/seller/analytics`.

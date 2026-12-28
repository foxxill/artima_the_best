# Программа продуктовой карты · цикл 3 · этап 3.6: отпуск, приостановка, закрытие бренда

**Дата:** 2026-12-28.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.5.6.
**Статус:** закрыт — бренд умеет уходить в отпуск (`HIDE_BUY`/`EXTEND_LEAD_TIME`) и запрашивать
закрытие; приостановленный бренд показывает `SYS-10` и не продаётся; сроки и SLA учитывают отпуск.

## 1. Что сделано

### 1.1 Схема и миграции

- `shop_status_vacation_restricted` (отдельная): `ALTER TYPE shops."ShopStatus" ADD VALUE`
  для `ON_VACATION` и `RESTRICTED`.
- `shop_vacation_close`: enum `shops.VacationMode` (`HIDE_BUY`, `EXTEND_LEAD_TIME`), поля
  `Shop.vacationFrom`, `vacationTo`, `vacationMode`, `vacationMessage`, `closeRequestedAt`,
  `closedAt`; CHECK-инварианты `Shop_vacation_range_chk` (пара дат, `to > from`),
  `Shop_vacation_mode_chk` (режим только с окном), `Shop_vacation_message_chk` (≤ 300),
  `Shop_on_vacation_chk` (`ON_VACATION` требует окна), `Shop_closed_at_chk` (`closedAt`
  только после запроса и не раньше него), `Shop_closed_status_chk` (`closedAt` только в
  `CLOSED`); частичный индекс `Shop_vacation_end_idx` по `vacationTo WHERE vacationMode IS NOT NULL`.
  Строка `DROP INDEX` дрейфа `catalog.Product_reviewState_submittedAt_idx` из сгенерированной
  миграции убрана (как в этапах 3.4–3.5).

### 1.2 Домен

- Kernel `shared/kernel/schedule/vacation.ts`: `VACATION_MODES`, фазы окна
  (`NONE|SCHEDULED|ACTIVE|ENDED`), `shiftDateOverVacation` (срок, не успевший до отпуска,
  удлиняется на остаток окна), `vacationExtraDays`, `shiftAcceptanceDeadline` (SLA принятия
  с даты окончания отпуска, `ORDER_ACCEPT_SLA_DAYS = 2`). Модуль в kernel, чтобы `catalog`,
  `cart`, `orders` и `shops` не импортировали домены друг друга.
- `shops/domain/vacation.ts`: `STOREFRONT_STATUSES = ACTIVE | ON_VACATION | RESTRICTED`,
  `isShopStorefrontVisible`, `shopVacationWindow`, `describeShopVacation` (`state`, `mode`,
  `message`, `hidesBuy`), `assertVacationPlan` → `422 VACATION_INVALID`, `assertLifecycleAllowed`
  → `412 INVALID_STATUS_TRANSITION`, `vacationStatusFor`, `vacationPurchaseBlock`,
  `shopAcceptsOrders`, `assertShopAcceptsOrders` → `409 SHOP_ON_VACATION` (`details`: `shopId`,
  `vacationFrom`, `vacationTo`, `message`) / `409 SHOP_CLOSING`, `shopShiftShipDate`,
  `shopExtraLeadDays`.
- `shops/domain/shop.entity.ts`: поля отпуска и закрытия в `Shop`/`UpdateShopPatch`,
  `ShopLifecycleInput`; `ShopRepository`: `applyLifecycle` (условный `updateMany` по статусу +
  поля + событие журнала в одной транзакции, гонка → `412`) и `finishVacation`
  (`ON_VACATION` → `ACTIVE` с очисткой окна).
- `shops/domain/shop-moderation.ts`: `SUSPEND` и `RECHECK` доступны из `ON_VACATION` и
  `RESTRICTED` (санкция не теряется из-за отпуска, карта §5.1).

### 1.3 Инфраструктура и API

- `PrismaShopRepository`: витринные выборки (`findActiveIds`, `findPublic`) по
  `STOREFRONT_STATUSES`; `applyLifecycle` и `finishVacation`; маппинг новых полей.
- `VacationService`: `applyVacation` (`set` — окно, режим, сообщение; `cancel` — вернуть
  `ACTIVE`), `requestClose` (`openOrders` через `BrandOrdersPort.openOrdersCount`;
  с открытыми заказами ставит `closeRequestedAt`, без них закрывает сразу и снимает окно
  отпуска; повтор идемпотентен).
- `StudioController`: `POST /api/studio/vacation` (`BRAND_SPACE` FULL) и
  `POST /api/studio/close-request` (`AGREEMENT` FULL, только владелец); DTO
  `setVacationSchema` (ISO-даты → `Date`, `discriminatedUnion` по `action`).
- `ShopsService`: `getShopBySlug` отдаёт витринные статусы и `410 SHOP_SUSPENDED`
  (`SYS-10`, `details`: `shopId`, `slug`, `name`); `getMyShop` лениво завершает истёкший отпуск.
- `PublicShop` и `toPublicShop`: `vacation` (`ShopVacationView | null`) и `acceptingOrders`.
- `catalog`: `describeAvailability(product, now, vacation)` — сдвиг `shipDate` и
  `canBuyNow = false` при активном `HIDE_BUY`; карточка товара отдаёт `shop.vacation` и
  `shop.acceptingOrders`; видимость бренда в листинге, архиве и отложенной публикации — по
  `isShopStorefrontVisible`.
- `cart`: `getCart` считает недоступным товар бренда в отпуске `HIDE_BUY` / при закрытии,
  `addItem` проверяет бренд и бросает `409 SHOP_ON_VACATION`/`SHOP_CLOSING`.
- `orders`: `checkout` блокирует покупку (`409 SHOP_ON_VACATION`/`SHOP_CLOSING`) и сдвигает
  `leadTimeDays` позиции на окно отпуска (`shopExtraLeadDays`); `BrandOrdersService`
  реализует `openOrdersCount` (`PENDING_PAYMENT|PAID|SHIPPED`).
- `community` и `search-items`: видимость бренда по `isShopStorefrontVisible` (бренд в отпуске
  остаётся в подписках, лентe и поиске).

### 1.4 Web

- `VacationPage` (`/seller/vacation`, `STU-21`): окно отпуска (даты «с … по …», окончание не
  включительно), режим, сообщение покупателям до 300 символов, «Включить отпуск» /
  «Выключить отпуск»; блок «Закрытие бренда» только владельцу (`AGREEMENT = FULL`) с
  результатом «Открытых заказов: N» и повторной проверкой; закрытый бренд — статус вместо формы.
- `SellerNav` — раздел «Отпуск» по праву `BRAND_SPACE`; `SellerPage` — статусы «в отпуске» и
  «ограничен», ссылка на витрину для витринных статусов.
- Витрина: `ShopStatusNotice` (`VacationNotice`, `ClosingNotice`) и `SuspendedShop` (`SYS-10`);
  `ShopPage` и `ProductPage` показывают плашку отпуска/блокировку и разбирают `410 SHOP_SUSPENDED`.
- `api/studio.ts` (`setVacation`, `cancelVacation`, `requestShopClose`) и хуки `queries.ts`
  (`useSetVacation`, `useCancelVacation`, `useRequestShopClose`) с инвалидацией бренда и витрины.
- Тесты: `VacationPage.test.tsx` (6), `ShopPage.test.tsx` (4), дополнения `ProductPage.test.tsx`
  (отпуск `HIDE_BUY`, `SYS-10`); фикстуры `PublicShop`/`Shop`/`ProductCard` получили новые поля.
## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261228115814_shop_status_vacation_restricted/migration.sql`,
  `apps/api/prisma/migrations/20261228120257_shop_vacation_close/migration.sql`;
- `apps/api/src/shared/kernel/schedule/vacation.ts` (+ `.spec.ts`);
- `apps/api/src/modules/shops/domain/vacation.ts` (+ `.spec.ts`);
- `apps/api/src/modules/shops/application/vacation.service.ts` (+ `.spec.ts`),
  `dto/vacation.dto.ts`;
- `apps/api/test/e2e/shop-vacation.e2e-spec.ts`;
- `apps/web/src/features/seller/VacationPage.tsx` (+ `.test.tsx`),
  `features/shop/ShopStatusNotice.tsx`, `features/shop/SuspendedShop.tsx`,
  `features/shop/ShopPage.test.tsx`;
- `docs/history/dev_stages/product-map-stage3.6.md` (этот отчёт).

Изменены: `prisma/schema/shops.prisma`, `shops/domain/shop.entity.ts`,
`shops/domain/shop.repository.ts`, `shops/domain/shop-moderation.ts`,
`shops/infrastructure/prisma-shop.repository.ts`, `shops/application/shops.service.ts`,
`shops/presentation/studio.controller.ts`, `shops/presentation/public-shop.ts`,
`shops/shops.module.ts`, `shops/index.ts`, `shared/kernel/orders/brand-orders.port.ts`,
`orders/application/brand-orders.service.ts`, `orders/application/checkout.service.ts`,
`catalog/domain/availability.ts`, `catalog/application/catalog.service.ts`,
`catalog/application/seller-catalog.service.ts`, `catalog/presentation/catalog.controller.ts`,
`cart/application/cart.service.ts`, `community/application/community.service.ts`,
`community/presentation/me-community.controller.ts`, `search/application/search-items.ts`;
спеки и фикстуры: `shops.service.spec.ts`, `brand-application.service.spec.ts`,
`shop-moderation.spec.ts`, `availability.spec.ts`, `cart.service.spec.ts`,
`catalog.service.spec.ts`, `product-moderation.service.spec.ts`,
`seller-catalog.service.spec.ts`, `community.service.spec.ts`,
`recommendation.service.spec.ts`, `search.service.spec.ts`;
e2e: `test/e2e/brand-approval.e2e-spec.ts`; web: `api/types.ts`, `api/studio.ts`,
`app/App.tsx`, `features/seller/queries.ts`, `features/seller/SellerNav.tsx`,
`features/seller/SellerPage.tsx`, `features/seller/labels.ts`,
`features/shop/ShopPage.tsx`, `features/product/ProductPage.tsx`, тесты-фикстуры
`PublicShop`/`Shop`/`ProductCard`; документация: `docs/API.md`, `docs/DATA-MODEL.md`,
`docs/ARCHITECTURE.md`, `docs/DEMO.md`, `docs/TESTING.md`, `docs/STATUS.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`.

## 3. Решения

- **Фаза отпуска считается по датам, а не по статусу.** `ON_VACATION` выставляется, когда окно
  уже началось; запланированный отпуск оставляет `ACTIVE`. Витрина, корзина и checkout смотрят
  на `now` и окно, поэтому отпуск «заканчивается сам» без воркера; кабинет при чтении
  (`getMyShop`) лениво возвращает `ACTIVE` и очищает окно. Фоновый воркер с письмом об окончании
  (`S-S03` п. 5) не заводился — в этапе 3.6 его нет, уведомления об отпуске относятся к
  следующему циклу работ по уведомлениям.
- **`ON_VACATION` остаётся витринным статусом.** Бренд в отпуске не пропадает из `/api/shops`,
  каталога, поиска и подписок (`BRD-13` — витрина остаётся, меняется только покупка). Витринные
  статусы вынесены в `STOREFRONT_STATUSES` и используются всеми модулями через `shops/index.ts`.
- **`410 SHOP_SUSPENDED` вместо `404` для приостановленного бренда.** Публичное состояние `SYS-10`
  должно быть отличимо от несуществующего бренда: страница бренда и карточка товара получают код
  и `details` (`shopId`, `slug`, `name`), витрина показывает «Бренд временно не принимает заказы».
  Скрытый бренд (`isHidden`) и остальные не-витринные статусы по-прежнему `404 SHOP_NOT_FOUND`.
- **Сдвиг сроков — консервативный, через kernel.** Срок, не успевший до начала отпуска, длится
  дольше на остаток окна; дата, укладывающаяся до `from`, не меняется. Формулы вынесены в
  `shared/kernel/schedule/vacation.ts`, чтобы `catalog` и `orders` не зависели от домена `shops`.
- **SLA принятия заказа считается функцией, а не полем.** Фактического SLA принятия в заказах
  ещё нет (этап 7.1), поэтому `shiftAcceptanceDeadline` готова и покрыта unit-тестами;
  подключение к таймерам заказа — на этапе 7.1.
- **Закрытие без воркера.** `POST /api/studio/close-request` при открытых заказах только ставит
  `closeRequestedAt` и блокирует покупки (`409 SHOP_CLOSING`); повторный запрос (кнопка
  «Проверить и завершить закрытие») закрывает бренд, когда открытых заказов не осталось.
  Автоматический переход по событию последнего заказа — вместе с воркерами жизненного цикла
  (этап 7.4), окна возвратов появятся в цикле 8.
- **`RESTRICTED` добавлен в enum, но пока не выставляется.** Значение и переходы
  (`SUSPEND`/`RECHECK`) готовы для санкций Trust & Safety (этап 10.2); `RESTRICTED` уже считается
  витринным статусом (санкция без остановки продаж).
- **`applyLifecycle` вместо прямого `update`.** Смена статуса, отпускные поля и событие журнала
  (`VACATION_SET`, `VACATION_CANCEL`, `CLOSE_REQUEST`) пишутся одной транзакцией с условным
  `updateMany` по прежнему статусу — гонка двух действий даёт `412 INVALID_STATUS_TRANSITION`.

## 4. Заглушки

- Новых заглушек нет. `ORDER_ACCEPT_SLA_DAYS = 2` — гипотеза до этапа 7.1 (SLA в заказах).
- `D-19` (реквизиты) и `ST-03` (KYC) не затрагивались.
## 5. Проверки

- `npx prisma validate` — зелёный; миграции `shop_status_vacation_restricted` и
  `shop_vacation_close` применены (`npx prisma migrate deploy`), клиент сгенерирован.
- `npm run test:unit -w art-shop-backend -- src/shared/kernel/schedule src/modules/shops src/modules/catalog/domain/availability.spec.ts`
  — 15 файлов / 241 тест зелёные.
- `npm run test:unit -w art-shop-backend` — 92 файла / 898 тестов зелёные.
- `npm run test:e2e -w art-shop-backend -- test/e2e/shop-vacation.e2e-spec.ts` — 5 тестов зелёные.
- `npm run test:e2e -w art-shop-backend -- test/e2e/brand-approval.e2e-spec.ts` — 8 тестов зелёные.
- `npm run test:e2e -w art-shop-backend` — 52 файла / 358 тестов зелёные (включая integration).
- `npm run lint -w art-shop-backend` — зелёный; `npm run depcruise -w art-shop-backend` — 560
  модулей, нарушений нет; `npm run typecheck -w art-shop-backend` — зелёный.
- `npm run web:check` — зелёный: eslint, tsc, vitest 82 файла / 369 тестов.

## 6. Ограничения и риски

- Воркера окончания отпуска и письма «отпуск закончился» нет: отпуск завершается по датам при
  чтении, статус в БД обновляется при следующем заходе бренда в кабинет (`getMyShop`).
  Уведомления об отпуске — следующий цикл работ по уведомлениям.
- Окна возвратов при закрытии бренда не проверяются: возвратов ещё нет (цикл 8). Сейчас закрытие
  ждёт только открытые заказы (`PENDING_PAYMENT`, `PAID`, `SHIPPED`), после появления возвратов
  условие нужно расширить (`STF-66`, `E-08`).
- Автоматического перехода в `CLOSED` по событию последнего заказа нет — нужен повторный
  `POST /api/studio/close-request` (кнопка «Проверить и завершить закрытие»).
- SLA принятия заказа не хранится в заказе (этап 7.1): функция `shiftAcceptanceDeadline` готова,
  но к таймерам не подключена.
- `RESTRICTED` в БД и переходах есть, но выставляющих его санкций нет (этап 10.2).
- `SUSPEND`/`REINSTATE` из отпуска не чистят окно отпуска: после `REINSTATE` активное окно
  продолжает действовать по датам (режим и сообщение сохраняются) — это осознанно, но стоит
  проверить на приёмке.
- Ручной сценарий `DEMO.md` §8.16 автоматикой не заменяется — в браузере не прогонялся.
- Дрейф индекса `catalog.Product_reviewState_submittedAt_idx` (см. этап 3.4 §3) остаётся; его
  `DROP INDEX` из новых миграций убирается вручную.

## 7. Следующий шаг

Этап 4.1 плана — URL-каркас и системные состояния (цикл 4 «Витрина и discovery»).
# Этап 6 — checkout, заказы и заглушка оплаты

> **Обновление Gate 0.** При `PAYMENT_FAKE_UI=sbp` `manual`-оплата ведёт на
> `/pay/sbp/:orderId`; отладочная `/dev/pay/:orderId` остаётся при `PAYMENT_FAKE_UI=dev`.
> Провайдер в БД — по-прежнему `fake`.

Этап 6 закрывает вертикальный сценарий покупки: корзина → checkout → заказы по мастерским →
резерв остатков → fake-оплата → отправка/получение или отмена. Реальные платежи, выплаты и
возвраты в MVP не входят.

## Что сделано

### 1. Схема и миграция

- `apps/api/prisma/schema/orders.prisma` — `Checkout`, `Order`, `OrderItem`,
  `OrderStatusHistory`, enum'ы `OrderStatus`, `CheckoutStatus`, `ActorType`.
- `apps/api/prisma/schema/payments.prisma` — `PaymentDeal`, `Payment`, enum'ы
  `PaymentDealStatus`, `PaymentStatus`.
- `platform.IdempotencyRecord` — единственный механизм идемпотентности.
- `shops.Shop.contactPhone` и `Shop.pickupAddress` — контакты для `sellerContacts`
  (nullable, старые мастерские не ломаются).
- Миграция `20261125185307_orders_payments_idempotency`: таблицы, индексы, FK,
  CHECK из MVP §9.2, seed `commission_rate_bps = 1000`.
- `OrderItem.coverUrlSnapshot` вместо `coverMediaIdSnapshot`, как в `CartItem`.
- Поля выплат (`payoutStatus`, `payoutHold`, `shipDeadlineAt`, `autoCompleteAt`) не создаются.

`prisma migrate diff` — `No difference detected`.

### 2. Резервы и каталог

- `StockRepository` принимает `DbTransaction`: checkout, оплата, отмена и restock идут
  в одной транзакции с заказом.
- MTO-варианты тоже получают `StockReservation`; `reservedQty` не меняется, но
  `salesCount` растёт при оплате и уменьшается при отмене.
- `commitReservation` пишет `ORDER_PAID`; `restock` — `ORDER_CANCELLED`.
- `CatalogService.reserve/commit/release/restock` обновляют `search.ProductSearchDoc`
  в той же транзакции.
- `CartService.updateQty` проверяет доступный остаток, как `POST /api/cart/items`.
- `getCheckoutCart` отдаёт внутренний снимок корзины, `removeItems` удаляет только
  оплаченные позиции.
- `CartItemView` дополнен `shopShippingPriceMinor`/`shopPickupAvailable` для checkout UI.

### 3. Заказы

`POST /api/checkout` с обязательным `Idempotency-Key`:

1. Ключ и `requestHash` (`buyerUserId` + тело) проверяются **до** чтения корзины:
   повтор после очистки корзины возвращает сохранённый ответ.
2. Каталог и мастерские перечитываются; проверяются `PUBLISHED`, `isActive`,
   остаток, владелец, цена (`409 PRICE_CHANGED`), способ получения.
3. Позиции группируются по `shopId`; на каждую мастерскую — отдельный `Order`.
4. В одной транзакции создаются `Checkout`, заказы, позиции, история и резерв.
5. После коммита вызывается `PaymentProvider.createPayment`.
6. В `auto` заказ переходит в `PAID`, резерв коммитится, корзина очищается.
7. Ответ сохраняется в `IdempotencyRecord`; повтор с тем же телом — тот же ответ,
   другое тело — `409 IDEMPOTENCY_KEY_REUSED`.

Номер заказа — `HM-YYYY-NNNNNN` из `orders.order_number_seq`.

### 4. Платежи

- Порт `PaymentProvider` — в `orders/domain/ports`, адаптер `FakePaymentProvider` — в
  `payments/infrastructure`.
- `PAYMENT_FAKE_MODE=auto` — платёж сразу `SUCCEEDED`;
  `manual` — `REQUIRES_ACTION` и `confirmationUrl` на `/dev/pay/:orderId`.
- `POST /api/orders/:id/pay` (`approve`/`decline`) требует `Idempotency-Key`.
- `PaymentDeal` и `Payment` проходят тот же путь, что будущая ЮKassa.
- `refund` — заглушка: остаток возвращается, деньги в MVP не возвращаются.

### 5. Статусы и таймеры

- `PENDING_PAYMENT → PAID → SHIPPED → COMPLETED`;
  `PENDING_PAYMENT → CANCELLED` (покупатель/таймер),
  `PAID → CANCELLED` (продавец, с restock).
- Каждый переход — условный `UPDATE … WHERE id = $1 AND status = $2` + запись
  `OrderStatusHistory`.
- `OrderExpiryWorker` раз в 60 секунд отменяет `PENDING_PAYMENT` старше
  `PAYMENT_TTL_MINUTES` и снимает резерв. В тестах выключен.
- Для доставки без трек-номера `ship` отвечает `422 TRACKING_REQUIRED`; самовывоз
  отправляется без трека.

### 6. API

| Метод | Путь | Доступ |
|---|---|---|
| `POST` | `/api/checkout` | покупатель + `Idempotency-Key` |
| `GET` | `/api/orders` | свои заказы |
| `GET` | `/api/orders/:id` | покупатель или владелец мастерской |
| `POST` | `/api/orders/:id/pay` | покупатель, `manual` + `Idempotency-Key` |
| `POST` | `/api/orders/:id/complete` | покупатель |
| `POST` | `/api/orders/:id/cancel` | покупатель (`PENDING_PAYMENT`) или продавец (`PAID`) |
| `GET` | `/api/seller/orders` | `SELLER`, только своя мастерская |
| `POST` | `/api/seller/orders/:id/ship` | `SELLER` |
| `POST` | `/api/seller/orders/:id/cancel` | `SELLER` |

Новые коды: `CART_EMPTY`, `IDEMPOTENCY_KEY_REQUIRED`, `IDEMPOTENCY_IN_PROGRESS`,
`IDEMPOTENCY_KEY_REUSED`, `PRICE_CHANGED`, `CART_ITEM_UNAVAILABLE`, `SHOP_NOT_ACTIVE`,
`PICKUP_UNAVAILABLE`, `DELIVERY_ADDRESS_REQUIRED`, `TRACKING_REQUIRED`,
`PAYMENT_NOT_REQUIRED`, `INVALID_STATUS_TRANSITION`, `ORDER_NOT_FOUND`.

### 7. Web

- `/checkout` — контакты покупателя, способ получения по каждой мастерской, адрес,
  итог. `Idempotency-Key` создаётся один раз на монтирование страницы.
- `/orders`, `/orders/:id` — список, состав, суммы, история, отмена/получение.
- `/seller/orders` — заказы мастерской, отправка, отмена.
- `/dev/pay/:orderId` — подтверждение/отклонение manual-платежа.
- `/cart` — кнопка «Оформить заказ» ведёт на `/checkout`; при недоступных товарах
  оформление заблокировано.
- В шапке — ссылка «Заказы», в кабинете — «Заказы мастерской».
- Форма создания мастерской принимает телефон и адрес самовывоза.

## Проверки

| Команда | Результат |
|---|---|
| `npm run lint`, `npm run depcruise`, `npm run typecheck` | ✅ |
| `npm run test:unit -w art-shop-backend` | ✅ 159 тестов |
| `npm run test:e2e -w art-shop-backend` | ✅ 82 теста (e2e + integration) |
| `npm run test -w art-shop-web` | ✅ 20 тестов |
| `npm run api:build` / `npm run web:build` | ✅ |
| `prisma migrate diff` | ✅ No difference detected |

E2E покрывают: две мастерские → два заказа; replay идемпотентности; гонку за последним
экземпляром; `PRICE_CHANGED`; самовывоз без трека; `TRACKING_REQUIRED`; отмену
покупателем/продавцом; manual approve/decline; просрочку и снятие резерва.

## Решения и ограничения

- `sellerContacts` записываются уже при checkout: покупатель после создания заказа
  видит имя/телефон/адрес мастерской. Это осознанное отклонение от §8.6 ради
  отображения pending-заказа; витрина и так публична.
- `WEB_PUBLIC_URL` (по умолчанию `http://localhost:5173`) используется для
  `confirmationUrl`; в проде задаётся адрес web-приложения.
- Реального эквайринга, вебхуков, выплат и возвратов нет.
- Рекомендации, `UserInteraction` и 30 демо-товаров — этап 7.
- Редактирование галереи после создания товара и настройки мастерской в UI всё ещё
  ограничены.
# Программа продуктовой карты · цикл 6 · этап 6.3: резервы, гонки, частичная недоступность

**Дата:** 2026-12-29.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.8.3.
**Статус:** закрыт — единственный экземпляр бронируется эксклюзивно и не продаётся дважды,
второй покупатель получает `409 ITEM_RESERVED_BY_OTHER`, истёкшие сессии закрывает воркер
`ReservationSweeper`, резервы сессии передаются заказам в одной транзакции.

## 1. Что сделано

### 1.1 Данные

- Миграция `checkout_sessions_logistics_reservations`: `catalog.StockReservation.kind`
  (`SOFT|EXCLUSIVE`, по умолчанию `SOFT`) и `checkoutSessionId` (резерв сессии до появления
  заказов); частичный уникальный индекс `StockReservation_exclusive_active_key`
  (`variantId` WHERE `kind = 'EXCLUSIVE' AND status = 'ACTIVE'`).
- Миграция `reservation_session_order_nullable`: `StockReservation.orderId`/`orderItemId`
  стали nullable — резерв сессии живёт без заказа.

### 1.2 API и логика

- `POST /api/checkout/session/reserve` — резерв позиций корзины на `PAYMENT_TTL_MINUTES`
  (15 минут). Вид резерва определяется режимом наличия: `ONE_OF_A_KIND` → `EXCLUSIVE`,
  остальные → `SOFT`. Повторный вызов при активном резерве возвращает текущее состояние.
- `409 ITEM_RESERVED_BY_OTHER` — вторая эксклюзивная бронь того же варианта (проверка активной
  брони + частичный уникальный индекс как страховка гонки).
- Статус резерва в `GET /api/checkout/session/review`: `groups[].reservation`
  (`NONE|ACTIVE|EXPIRED`, `expiresAt`, `conflicts[]`), блокеры `RESERVATION_EXPIRED`.
- `DELETE /api/checkout/session` снимает резервы сессии (`RELEASED`, `reservedQty` возвращается).
- `POST /api/checkout` с `sessionId` снимает резерв сессии и создаёт резервы заказов в одной
  транзакции: гонка двух оформлений одного экземпляра даёт одному покупателю заказ, второму —
  `409 ITEM_RESERVED_BY_OTHER` / `409 OUT_OF_STOCK`.
- Воркер `ReservationSweeper` (`orders`, флаг `PAYMENT_EXPIRY_WORKER_ENABLED`): закрывает
  истёкшие сессии (`EXPIRED`), снимает их резервы и освобождает «осиротевшие» истёкшие брони.

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261229124823_reservation_session_order_nullable/migration.sql`;
- `apps/api/src/modules/orders/application/reservation-sweeper.worker.ts`;
- `apps/api/test/e2e/checkout-reservations.e2e-spec.ts`;
- `docs/history/dev_stages/product-map-c6-s3.md` (этот отчёт).

Изменены: `apps/api/prisma/schema/catalog.prisma`;
`apps/api/src/modules/catalog/{index.ts,domain/stock.entity.ts,domain/stock.repository.ts,
infrastructure/prisma-stock.repository.ts,application/catalog.service.ts}`;
`apps/api/src/modules/orders/{orders.module.ts,application/checkout-session.service.ts,
application/checkout.service.ts,application/dto/checkout.dto.ts}`;
документация: `docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `docs/STATUS.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`,
`.cline/skills/artima-development/references/artima-repo-facts.md`.

## 3. Решения

- **Вид резерва выводится из режима наличия.** `ONE_OF_A_KIND` всегда `EXCLUSIVE`, остальные
  режимы — `SOFT`: бренд не настраивает это вручную, а инвариант «не более одной активной
  эксклюзивной брони» держит частичный уникальный индекс.
- **Резерв сессии живёт без заказа.** `orderId`/`orderItemId` стали nullable, а связь с сессией
  хранит `checkoutSessionId`: так бронь появляется до `POST /api/checkout` и не требует
  фиктивного заказа.
- **Передача резерва заказам — в одной транзакции.** Сначала снимается резерв сессии, затем
  создаются резервы заказов: иначе собственная бронь блокировала бы оформление.
- **Воркер использует существующий флаг.** `ReservationSweeper` включается
  `PAYMENT_EXPIRY_WORKER_ENABLED`: окно резерва совпадает с окном оплаты, отдельный флаг не нужен.

## 4. Заглушки

- Автоматическое аннулирование второго платежа при гонке двух авторизаций (`CRT-18`) —
  этап 6.4: сейчас гонка отсекается на резерве, реального платежа и вебхуков ещё нет.

## 5. Проверки

- `npm run prisma:validate` — схема валидна; миграции применены к `art_shop` и `art_shop_test`.
- `npm run test:e2e -w art-shop-backend -- test/e2e/checkout-reservations.e2e-spec.ts` — 3 теста
  зелёные (эксклюзивная бронь, отмена сессии, истечение воркером).
- `npm run api:check` — зелёный: eslint, depcruise (0 нарушений), tsc, unit, e2e/integration.
- `npm run web:check` — зелёный: eslint, tsc, vitest 528.

## 6. Ограничения и риски

- Мягкий резерв не блокирует добавление в корзину: пока экземпляр забронирован, второй
  покупатель получает `409 QTY_EXCEEDS_STOCK` при добавлении и `409 ITEM_RESERVED_BY_OTHER`
  при резерве. Отдельного экрана «экземпляр сейчас оформляет другой» с подборкой похожих нет
  (кандидат в этап 6.4/7.1).
- Конкурентность проверена последовательными сценариями и уникальным индексом; отдельного
  нагрузочного теста на одновременные запросы нет.

## 7. Следующий шаг

Этап 6.4 «Платёжный провайдер: порт, 3DS, вебхуки, split, аннулирование» (§4.8.4 плана).

# Программа продуктовой карты · цикл 6 · этап 6.4: платёжный провайдер — порт, 3DS, вебхуки, split, аннулирование

**Дата:** 2026-12-29.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.8.4.
**Статус:** закрыт — порт провайдера расширен (`createIntent`/`capture`/`cancel`/`refund`/
`verifyWebhook`), вебхук проверяет подпись и идемпотентен по `providerEventId`, доля платежа
(`PaymentSplit`) живёт по заказу бренда, аннулирование частичное, `PAYMENT_FAILED` ведёт на
`COM-07`.

## 1. Что сделано

### 1.1 Данные

- Миграция `payments_provider_guest_checkout` (часть 6.4): `payments.PaymentStatus` расширен
  `AUTHORIZED`, `CAPTURED`, `PARTIALLY_REFUNDED`, `REFUNDED`; новые `payments.PaymentEvent`
  (`providerEventId @unique`), `payments.PaymentSplit` (`@@unique([paymentId, orderId])`,
  `captureMode ON_ACCEPT|IMMEDIATE`), `payments.PayoutAccount` (`shopId @unique`).
- CHECK-инварианты: `amountMinor = platformFeeMinor + sellerPayoutMinor`, `CAPTURED` требует
  `capturedAt`, `CANCELLED` — `cancelledAt`, непустые `provider`/`providerEventId`/`type`,
  `requisites` — объект JSON. Бэкфилл: каждому существующему платежу создана доля по статусу.

### 1.2 API и логика

- Порт `PaymentProvider`: `createIntent` (авторизация на сумму заказа), `confirmPayment`
  (3DS-заглушка fake-режима), `capture` (списание доли при принятии заказом брендом, этап 7.1),
  `cancel` (аннулирование без возврата), `refund`, `verifyWebhook`.
- `FakePaymentProvider`: `auto` — платёж `SUCCEEDED` и доля `CAPTURED`; `manual` —
  `REQUIRES_ACTION` + `confirmationUrl` и доля `AUTHORIZED`; `capture` переводит `AUTHORIZED`
  в `CAPTURED`; `cancel` закрывает неоплаченный/авторизованный платёж и долю.
- `POST /api/payments/webhook` — HMAC-SHA256 сырого тела (`X-Payment-Signature`,
  `PAYMENT_WEBHOOK_SECRET`), `401 WEBHOOK_SIGNATURE_INVALID`; идемпотентность по
  `PaymentEvent.providerEventId` (повтор → `{ duplicate: true }`); события `payment.authorized`,
  `payment.captured`, `payment.failed`, `payment.cancelled`, `payment.refunded`.
- `GET /api/payments/:id/status` — статус платежа и доли; чужой платёж — `404 ORDER_NOT_FOUND`.
- Заказ переводится через публичный контракт `orders`: `confirmPaidByPayment` (`PAID`, списание
  остатка) и `failByPayment` (`CANCELLED`, возврат резерва) — `payments` не пишет чужие таблицы.
- Момент списания (`D-08`): `captureMode = IMMEDIATE` для заказов из `MADE_TO_ORDER`/`PREORDER`,
  иначе `ON_ACCEPT`.
- Web: `PaymentFailedPage` (`COM-07`, `/checkout/payment-failed`).

## 2. Файлы

Созданы: `apps/api/prisma/migrations/20261229133303_payments_provider_guest_checkout/migration.sql`;
`apps/api/src/modules/payments/{domain/payment-status.ts,domain/payment.entity.ts,
domain/payment.repository.ts,domain/payment-status.spec.ts,infrastructure/prisma-payment.repository.ts,
application/payment.service.ts,presentation/payments.controller.ts}`;
`apps/api/test/e2e/payments-webhook.e2e-spec.ts`;
`apps/web/src/features/orders/{PaymentFailedPage.tsx,PaymentFailedPage.test.tsx}`;
`docs/history/dev_stages/product-map-c6-s4.md` (этот отчёт).

Изменены: `apps/api/prisma/schema/payments.prisma`;
`apps/api/src/modules/payments/{index.ts,payments.module.ts,infrastructure/fake-payment.provider.ts}`;
`apps/api/src/modules/orders/{index.ts,orders.module.ts,domain/ports/payment-provider.port.ts,
application/checkout.service.ts,application/order.service.ts}`;
`apps/api/src/shared/kernel/config/index.ts`, `apps/api/.env.example`;
документация: `docs/API.md`, `docs/DATA-MODEL.md`, `docs/decisions/0007-payments-commission-and-ledger.md`,
`docs/STATUS.md`, `docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`.

## 3. Решения

- **Платёж остаётся на заказ, доля — одна.** Единый intent на checkout (N долей) — отдельный шаг
  после `D-08`: контракт `POST /api/checkout` и существующие e2e при этом не ломаются, а
  `PaymentSplit` уже хранит разрез по заказам.
- **`SUCCEEDED` не заменяется на `CAPTURED`.** Fake-режим `auto` сохраняет прежний статус, чтобы
  не ломать контракт и отчёты; новые статусы работают в потоке вебхуков и реального провайдера.
- **Вебхук меняет заказ только через `OrderService`.** `payments` не читает и не пишет
  `orders.*`: переход статуса, списание остатка и рекомендации остаются в `orders`.
- **Подпись считается по сырому телу.** `rawBody: true` в `main.ts` и в e2e; без сырого тела
  подпись считалась бы по пересобранному JSON и ломалась при смене порядка ключей.

## 4. Заглушки

- Провайдер — `FakePaymentProvider` (`ST-02`); реальный адаптер и его вебхуки — после `D-09`.
- `refund` — no-op (возвраты — этап 8.4); `PayoutAccount` — только данные (выплаты — этап 9.3).
- Списание по принятию заказа брендом вызывает этап 7.1: метод `capture` готов и покрыт e2e.

## 5. Проверки

- `npm run prisma:validate` — схема валидна; миграция применена к `art_shop` и `art_shop_test`.
- `npm run test:unit -w art-shop-backend -- src/modules/payments` — 5 тестов маппинга статусов.
- `npm run test:e2e -w art-shop-backend -- test/e2e/payments-webhook.e2e-spec.ts` — 6 тестов
  (3DS-ожидание, подпись, частичное аннулирование, повтор вебхука, `authorized → capture →
  captured`, статус платежа).
- `npm run api:check` — зелёный: eslint, depcruise (0 нарушений), tsc, unit 1146, e2e 449.
- `npm run web:check` — зелёный: eslint, tsc, vitest 537.

## 6. Ограничения и риски

- Реального провайдера и его подписи нет: формат события и заголовок — контракт заглушки,
  при подключении провайдера меняется только адаптер.
- `PAYMENT_WEBHOOK_SECRET` по умолчанию задан в конфиге для dev/тестов; в проде секрет обязателен
  (проверка значения — при подключении реального провайдера).
- Гонка двух авторизаций одного экземпляра (`CRT-18`) отсекается резервом (этап 6.3); авто-
  аннулирование второго платежа появится вместе с реальным провайдером.

## 7. Следующий шаг

Этап 6.5 «Гостевой checkout, magic-link, привязка заказов» (§4.8.5 плана).

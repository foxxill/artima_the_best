# ADR-0007: платёж, комиссия и леджер

**Статус:** принято, уточняется (этапы 6.2–6.4 и 9.1–9.5 программы) · **Область:** `payments`,
`finance` (новая схема), `orders`, `platform` · **Дата:** 2026-12-27
**Связанные документы:** [`docs/product/product-map-plan-v1.md`](../product/product-map-plan-v1.md)
(§4.9, §4.10, §4.13); [`docs/API.md`](../API.md); [`docs/DATA-MODEL.md`](../DATA-MODEL.md);
[`docs/decisions/0009-marketplace-legal-and-money-model.md`](0009-marketplace-legal-and-money-model.md).
**Открытые решения:** `D-01` (кто продавец и налоговый агент), `D-05` (налоги и ККТ),
`D-08` (мультибрендовый checkout и момент списания), `D-09` (провайдер), `D-10` (ставка
комиссии), `D-11` (hold и график выплат), `D-12` (chargeback).

## Контекст

1. Сейчас платёж — `FakePaymentProvider` (`PAYMENT_PROVIDER=fake`), заказ переходит в
   `PAID` по ручной или автоматической симуляции; реальных вебхуков, частичных возвратов и
   выплат брендам нет.
2. Комиссия считается в `orders` как снимок на момент checkout; отдельного учёта денег
   (кто кому сколько должен) нет.
3. Checkout уже группирует корзину по мастерским и создаёт по заказу на бренд — контракт
   `POST /api/orders` менять нельзя без версии.
4. Деньги — самая чувствительная часть: повторные вебхуки, двойные списания и расхождение
   балансов недопустимы. При этом юридическая модель (`D-01`) ещё не решена.

## Решение

1. **Провайдер — порт, не ветвление в домене.** `PaymentProvider` (`createIntent`,
   `capture`, `refund`, `pollStatus`, `verifyWebhook`) с реализациями `FakePaymentProvider`
   (сейчас) и `ProviderPaymentProvider` (после `D-09`). Режим — конфиг (`PAYMENT_MODE`,
   `PAYMENT_CAPTURE_MODE = on_accept | immediate`), в БД всегда пишется фактический `provider`.
2. **Checkout-сессия — отдельная сущность.** `orders.Checkout` уже есть; в этапе 6.2 она
   получает шаги, снимок расчётов (подытоги, доставка, комиссия, налоги) и `idempotencyKey`.
   Заказы по-прежнему создаются по брендам: мультибрендовый платёж — один intent на сессию,
   N заказов, связь `Payment → Checkout`.
3. **Леджер — двойная запись.** Новая схема `finance`:
   `Account` (тип: `buyer_receivable`, `brand_payable`, `platform_revenue`, `tax_payable`,
   `provider_clearing`, `refund_clearing`), `LedgerEntry` (append-only: `debitAccountId`,
   `creditAccountId`, `amountMinor`, `currency`, `reason`, `refs`, `createdAt`),
   `LedgerTransaction` (группа проводок с идемпотентным ключом).
   Материализованные балансы — `AccountBalance` (пересчитываемые), источник истины — проводки.
4. **Идемпотентность — обязательна.** Любая денежная мутация принимает `Idempotency-Key`
   (или детерминированный ключ от `orderId + reason`), повторный вебхук не создаёт вторую
   проводку. Уникальный индекс на `(provider, externalId)` у платежей и на
   `LedgerTransaction.idempotencyKey`.
5. **Комиссия — правило в БД.** `finance.CommissionRule` (`brandId?`, `bps`, `basis`
   (`goods_after_discount` + опционально `shipping`), `validFrom`, `comment`). Дефолт
   `1000 bps` — гипотеза до `D-10`, помечается в данных и в ответах как `hypothesis`.
6. **Выплаты — батч с ручным подтверждением.** `finance.Payout` (`brandId`, период, сумма,
   статус `PENDING|APPROVED|SENT|FAILED|ON_HOLD`), hold — из конфига (`D-11`). Пока нет
   провайдера, статус `SENT` ставится вручную и в ответах отдаётся
   `requiresManualProcessing: true` — заглушка не имитирует успех.
7. **Возвраты и споры — проводки, не правки сумм.** Возврат — `refund` у провайдера +
   обратные проводки + запись `finance.Dispute` (причина, распределение убытка по конфигу
   `D-12`).
8. **Юридическая модель — переключаемая.** Кто продавец и кто выбивает чек (`D-01`) —
   конфиг `PAYMENT_LEGAL_MODEL = operator | brand`; `finance.TaxRule` и шаблон чека —
   данные. Код не содержит ставок и реквизитов.

## Последствия

- **Плюсы:** балансы брендов и платформы выводятся из проводок и проверяемы; смена модели и
  провайдера — конфиг + новый адаптер; повторные вебхуки безопасны.
- **Минусы:** больше таблиц и транзакционных границ; нужен инструмент сверки (reconciliation)
  и наблюдаемость по зависшим проводкам; тесты денежных путей обязательны на каждом шаге.
- **Ограничения:** фискализация и налоги — заглушки (`ST-04`); реальный провайдер не
  подключается до `D-09`; мультибрендовый checkout включается флагом после `D-08`.
- **Что уточняется:** состав счетов (этап 9.2), правило распределения убытка (9.3),
  формат отчёта сверки (9.5), версия контракта `POST /api/orders` при мультибрендовом платеже
  (6.2).

## Уточнение по этапу 6.4 (реализовано)

1. **Порт:** `PaymentProvider` = `createIntent`, `confirmPayment` (3DS-заглушка fake-режима),
   `capture`, `cancel`, `refund`, `verifyWebhook`. `orders` зависит только от порта, адаптер —
   `FakePaymentProvider` в `payments` (`ST-02`); реальный провайдер — после `D-09`.
2. **Статусы:** `PaymentStatus` расширен `AUTHORIZED`, `CAPTURED`, `PARTIALLY_REFUNDED`,
   `REFUNDED`; `SUCCEEDED` остаётся статусом fake-режима `auto` (совместимость контракта).
   Маппинг статусов провайдера — чистая функция `payments/domain/payment-status.ts`.
3. **Split:** `payments.PaymentSplit` — доля платежа по заказу бренда с `captureMode`
   (`ON_ACCEPT` — списание при принятии заказом брендом, этап 7.1; `IMMEDIATE` — сразу для
   `MADE_TO_ORDER`/`PREORDER`). Сейчас платёж создаётся на заказ (одна доля); переход на единый
   intent checkout (N долей) — отдельным шагом после `D-08`, контракт `POST /api/checkout`
   при этом не меняется.
4. **Вебхуки:** `POST /api/payments/webhook` — подпись HMAC-SHA256 по сырому телу
   (`X-Payment-Signature`, `PAYMENT_WEBHOOK_SECRET`), идемпотентность по
   `PaymentEvent.providerEventId`. Событие меняет статус платежа и долю, а заказ переводит через
   публичный контракт `orders` (`confirmPaidByPayment` / `failByPayment`).
5. **Аннулирование:** частичное — отменяется доля и платёж одного заказа, остальные заказы
   checkout не затрагиваются; списанный платёж не аннулируется (для него — `refund`, этап 8.4).
6. **Выплаты:** `payments.PayoutAccount` — только данные (реквизиты и `verifiedAt`); hold,
   леджер и выплаты — этапы 9.2–9.3.

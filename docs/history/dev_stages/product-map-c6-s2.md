# Программа продуктовой карты · цикл 6 · этап 6.2: checkout-сессия, доставка по брендам, налоги

**Дата:** 2026-12-29.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.8.2.
**Статус:** закрыт — оформление идёт шагами `COM-02…COM-05` в checkout-сессии, доставка считается
по профилю бренда (4 типа тарифов, зоны РФ), налог — по `TaxRule`, обязательные согласия
проверяются до создания заказов, `POST /api/checkout` принимает `sessionId`.

## 1. Что сделано

### 1.1 Данные

- Миграция `checkout_sessions_logistics_reservations`: новая схема `logistics` —
  `ShippingProfile` (`shopId @unique`, `handlingDays`, `freeFromMinor`, `isActive`),
  `ShippingMethod` (`code`, `name`, `kind COURIER|POST|PICKUP`,
  `tariffKind FIX|PER_ITEM|WEIGHT|FREE_FROM`, `tariffMinor`, `freeFromMinor`, `minDays`,
  `maxDays`, `zones[]`, `isActive`, `position`; `@@unique([profileId, code])`), `TaxRule`
  (`code @unique`, `rateBps`, `isIncluded`, `isActive`; сид `VAT_20` — 2000 bps, включён в цену).
  CHECK: неотрицательные сроки и суммы, `maxDays >= minDays`, `rateBps BETWEEN 0 AND 10000`.
- `orders.CheckoutSession` (`status OPEN|COMPLETED|CANCELLED|EXPIRED`,
  `step CONTACT|SHIPPING|PAYMENT|REVIEW`, контакт, `address Json?`, `shipping Json`,
  `paymentMethod`, `totals Json?`, `consents Json`, `expiresAt`; индексы
  `[buyerUserId, status]` и `[status, expiresAt]`; CHECK `expiresAt > createdAt`).
- Миграция `shipping_profile_min_order`: `ShippingProfile.minOrderMinor` (`P2`-поле) с CHECK.

### 1.2 API

- Новый модуль `logistics` (схема `logistics`): домен `shipping-calculator.ts`
  (`quoteShippingMethod`, `quoteShippingProfile`, `pickDefaultQuote`, `calculateTax`,
  `deliveryDays`), `LogisticsService` (`quoteForShops`, `getTaxRule`, `calculateTax`,
  `getProfile`, `saveProfile`), `GET/PUT /api/studio/shipping` (`SELLER`, права
  `ORDERS:READ`/`ORDERS:FULL`).
- Checkout-сессия в `orders`: `CheckoutSessionService` + `CheckoutSessionController` —
  `POST /api/checkout/session`, `PATCH …/contact`, `PATCH …/shipping`, `PATCH …/payment`,
  `GET …/review`, `DELETE /api/checkout/session`. Одна открытая сессия на покупателя, срок
  `CHECKOUT_SESSION_TTL_MINUTES` (60 минут).
- `CheckoutSessionView`: группы по брендам с продавцом, позициями, `deliveryOptions[]`,
  выбранным методом, `deliveryError`, `shippingCostMinor`, `minOrderMinor`/`minOrderShortfallMinor`,
  сроком, статусом резерва; `totals`, `tax` (`rateBps`, `taxMinor`, `note`), `blockers[]`,
  `canSubmit`.
- `POST /api/checkout` принимает `{ sessionId }`: контакт, доставка и согласия берутся из сессии,
  старый контракт (`contactName`/`contactPhone`/`delivery`) сохранён. Заказ получает
  `shippingMethodId`/`shippingMethodName` выбранного метода и его цену.
- Ошибки: `404 CHECKOUT_SESSION_NOT_FOUND`, `409 CHECKOUT_SESSION_CLOSED`,
  `409 CHECKOUT_SESSION_EXPIRED`, `422 DELIVERY_NOT_AVAILABLE`, `422 DELIVERY_ADDRESS_REQUIRED`,
  `422 DELIVERY_METHOD_NOT_FOUND`, `422 DELIVERY_SHOP_MISMATCH`, `422 CONSENT_REQUIRED`,
  `422 TAX_MODEL_UNAVAILABLE`, `422 CONTACT_REQUIRED`.
- Конфиг: `CHECKOUT_SESSION_TTL_MINUTES` (60), `TAX_RATE_BPS` (2000).

### 1.3 Web

- `CheckoutPage` переписан на шаги `COM-02…COM-05`: контакт → доставка по брендам (метод из
  профиля, адресная книга, адрес) → оплата (способ и обязательные согласия) → проверка
  (продавец, доставка, налог, итог) → `POST /api/checkout` с `sessionId` и `Idempotency-Key`.
- `api/checkout.ts` + `api/checkout-types.ts`, хуки `useCheckoutSession`, `useCheckoutContact`,
  `useCheckoutShipping`, `useCheckoutPayment`, `useCheckoutReserve`, `useCancelCheckoutSession`.

## 2. Файлы

Созданы:

- `apps/api/prisma/schema/logistics.prisma`;
- `apps/api/prisma/migrations/20261229124602_checkout_sessions_logistics_reservations/migration.sql`,
  `apps/api/prisma/migrations/20261229124941_shipping_profile_min_order/migration.sql`;
- `apps/api/src/modules/logistics/{index.ts,logistics.module.ts}`,
  `…/domain/{shipping.entity.ts,shipping-calculator.ts,shipping-calculator.spec.ts,shipping.repository.ts}`,
  `…/infrastructure/prisma-shipping.repository.ts`,
  `…/application/{logistics.service.ts,dto/shipping-profile.dto.ts}`,
  `…/presentation/studio-shipping.controller.ts`;
- `apps/api/src/modules/orders/domain/{checkout-session.entity.ts,checkout-session.repository.ts}`,
  `…/infrastructure/prisma-checkout-session.repository.ts`,
  `…/application/{checkout-session.service.ts,dto/checkout-session.dto.ts}`,
  `…/presentation/checkout-session.controller.ts`;
- `apps/api/test/e2e/checkout-session.e2e-spec.ts`;
- `apps/web/src/api/{checkout.ts,checkout-types.ts}`;
- `docs/history/dev_stages/product-map-c6-s2.md` (этот отчёт).

Изменены: `apps/api/prisma/schema/{base.prisma,orders.prisma}`;
`apps/api/src/app.module.ts`; `apps/api/src/shared/kernel/config/index.ts`;
`apps/api/src/modules/orders/{index.ts,orders.module.ts,application/checkout.service.ts,
application/dto/checkout.dto.ts}`; `apps/api/src/modules/catalog/{index.ts,
application/catalog.service.ts}`;
`apps/web/src/features/orders/{CheckoutPage.tsx,CheckoutPage.test.tsx,queries.ts}`,
`apps/web/src/api/orders-types.ts`;
документация: `docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `docs/STATUS.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`,
`.cline/skills/artima-development/references/artima-repo-facts.md`.

## 3. Решения

- **Профиль доставки — отдельный модуль `logistics`.** Схема `logistics` и расчёт доставки не
  принадлежат `orders`: заказы только спрашивают цену и сроки через `LogisticsService`.
- **Бренд без профиля продолжает работать.** Пока бренд не настроил методы, сессия отдаёт
  `legacy:<shopId>:shipping`/`legacy:<shopId>:pickup` по старой цене `Shop.shippingPriceMinor` —
  существующие заказы и e2e не ломаются.
- **Налог — информационная строка.** `taxMinor` выделяется из суммы по ставке `TAX_RATE_BPS`
  (`D-01`), итог заказа не меняется: модель продаж не решена, а чеки и фискализация — этап 9.5.
- **Согласия обязательны только в сессии.** Прямой `POST /api/checkout` без `sessionId` сохраняет
  прежний контракт (обратная совместимость e2e и внешних клиентов).
- **`DELIVERY_NOT_AVAILABLE` — `422`, а не `412`.** Ошибки оформления идут группой `422`, как
  остальные проверки checkout.

## 4. Заглушки

- `ST-16` (справочник регионов и адресов): зоны — свободные строки, вес позиции — константа
  0.5 кг, город/регион адреса не валидируются по ФИАС.
- `ST-04` (налоговые ставки): ставка одна — `TAX_RATE_BPS` (20 %), правило ищется в `TaxRule`.

## 5. Проверки

- `npm run prisma:validate` — схема валидна; миграции применены к `art_shop` и `art_shop_test`.
- `npm run test:unit -w art-shop-backend -- src/modules/logistics` — 12 тестов зелёные
  (4 типа тарифов, зоны, самовывоз, порог, налог).
- `npm run test:e2e -w art-shop-backend -- test/e2e/checkout-session.e2e-spec.ts` — 5 тестов
  зелёные (сессия, шаги, зона доставки, мультибрендовый checkout, согласия).
- `npm run test:e2e -w art-shop-backend -- test/e2e/orders.e2e-spec.ts` — 7 тестов зелёные
  (старый контракт checkout сохранён).
- `npm run api:check` — зелёный: eslint, depcruise (0 нарушений), tsc, unit, e2e/integration.
- `npm run web:check` — зелёный: eslint, tsc, vitest 528 (включая `CheckoutPage.test.tsx` — 6).

## 6. Ограничения и риски

- Профиль доставки настраивается только через API (`PUT /api/studio/shipping`): экрана в
  кабинете бренда нет (кандидат в этап 7.3 «Отправки и трекинг»).
- Расчётная дата доставки в карточке товара по-прежнему идёт через заглушку `ST-16`
  (`StubDeliveryEstimator`): профиль бренда используется в checkout-сессии, а не в PDP.
- Налог не влияет на итог заказа и не попадает в чек: фискализация — этап 9.5.

## 7. Следующий шаг

Этап 6.3 «Резервы, гонки, частичная недоступность» (§4.8.3 плана).


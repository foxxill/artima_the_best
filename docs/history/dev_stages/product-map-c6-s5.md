# Программа продуктовой карты · цикл 6 · этап 6.5: гостевой checkout, magic-link, привязка заказов

**Дата:** 2026-12-29.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.8.5.
**Статус:** закрыт — гость оформляет заказ без аккаунта, получает письмо со ссылкой
отслеживания, отменяет заказ или сообщает о проблеме, а после регистрации привязывает заказы к
аккаунту по magic-link.

## 1. Что сделано

### 1.1 Данные

- Миграция `payments_provider_guest_checkout` (часть 6.5): `orders.Checkout.buyerUserId` и
  `orders.Order.buyerUserId` стали nullable, добавлены `Checkout.buyerEmail` и
  `Order.buyerEmailSnapshot` (бэкфилл из `identity.Account`), новая `orders.GuestOrderAccess`
  (`tokenHash @unique`, `expiresAt`, `revokedAt`, `lastUsedAt`; CHECK `email LIKE '%@%'` и
  `expiresAt > createdAt`).
- Шаблон письма `order.track_link` (`orderNumber`, `link`, `webUrl`, `expiresAt`) — сид миграции;
  тип события добавлен в реестр `notifications` (`ORDER_EVENT_TYPES`).

### 1.2 API и логика

- `POST /api/checkout` доступен без входа (`OptionalAuthGuard`): корзина по cookie `guest_cart`,
  `buyerEmail` обязателен (`422 EMAIL_REQUIRED`), заказ создаётся с `buyerUserId = null` и
  `buyerEmailSnapshot`; после оформления на email уходит письмо со ссылкой `/track/{token}`.
- `POST /api/track/orders` — email + номер заказа → письмо со ссылкой (`ORD-05`); несовпадение —
  `404 ORDER_NOT_FOUND` (ответ одинаков для чужого email и номера).
- `GET /api/track/orders/:token` — заказы группы, таймлайн, трекинг и доступные действия;
  `404 TRACK_LINK_NOT_FOUND`, `410 LINK_EXPIRED`, `410 LINK_REVOKED`.
- `POST /api/orders/:id/guest-actions` — `cancel` (только `PENDING_PAYMENT`, платёж
  аннулируется без возврата) и `problem` (запись в историю заказа, `meta.kind = GUEST_PROBLEM`).
- `POST /api/auth/claim-orders` — привязка заказов к аккаунту по magic-link, выданному на тот же
  email (`403 TRACK_LINK_EMAIL_MISMATCH`); заказы получают `buyerUserId`, ссылка отзывается.
- В БД хранится только SHA-256 хеш токена; срок жизни — `GUEST_ORDER_LINK_TTL_DAYS` (14 дней).
- Web: `TrackOrderPage` (`PUB-28`, `/track` и `/track/:token`), `CheckoutSuccessPage` (`COM-06`,
  `/checkout/success/:groupId`), `GuestCheckout` (форма без аккаунта на `/checkout`).

## 2. Файлы

Созданы: `apps/api/src/modules/orders/{domain/guest-order-token.ts,
application/guest-order.service.ts,application/dto/guest-order.dto.ts,
presentation/track.controller.ts,presentation/guest-orders.controller.ts}`;
`apps/api/src/shared/kernel/orders/guest-orders.port.ts`;
`apps/api/src/modules/identity/application/dto/claim-orders.dto.ts`;
`apps/api/test/e2e/guest-checkout.e2e-spec.ts`;
`apps/web/src/features/orders/{TrackOrderPage.tsx,TrackOrderPage.test.tsx,
CheckoutSuccessPage.tsx,CheckoutSuccessPage.test.tsx,GuestCheckout.tsx,GuestCheckout.test.tsx}`;
`docs/history/dev_stages/product-map-c6-s5.md` (этот отчёт).

Изменены: `apps/api/prisma/schema/orders.prisma`;
`apps/api/src/modules/orders/{index.ts,orders.module.ts,orders-ports.module.ts,
domain/order.entity.ts,domain/order.repository.ts,infrastructure/prisma-order.repository.ts,
application/checkout.service.ts,application/order.service.ts,application/dto/checkout.dto.ts,
presentation/checkout.controller.ts}`;
`apps/api/src/modules/cart/{index.ts,domain/cart.repository.ts,application/cart.service.ts,
infrastructure/prisma-cart.repository.ts}`;
`apps/api/src/modules/identity/presentation/auth.controller.ts`;
`apps/api/src/modules/notifications/domain/notification-event.entity.ts`;
`apps/api/src/shared/kernel/config/index.ts`, `apps/api/.env.example`, `apps/api/src/main.ts`;
`apps/api/test/global-setup.ts`;
web: `apps/web/src/api/{orders.ts,orders-types.ts}`, `apps/web/src/app/App.tsx`,
`apps/web/src/features/orders/{CheckoutPage.tsx,CheckoutPage.test.tsx}`,
`apps/web/src/features/admin/AdminOrdersPage.tsx`,
`apps/web/src/features/static/{StaticPages.tsx,sections.ts}`;
документация: `docs/API.md`, `docs/DATA-MODEL.md`, `docs/STATUS.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`.

## 3. Решения

- **Привязка заказов требует magic-link, а не только совпадения email.** Подтверждения email в
  продукте ещё нет (`ACCF-02`, этап 13.1): без ссылки любой, кто зарегистрировался на чужой
  email, получил бы чужие заказы. Ссылка из письма доказывает владение почтой.
- **Ссылка открывает всю группу checkout.** `GuestOrderAccess` привязан к `checkoutId`, а не к
  заказу: покупатель видит все заказы брендов одной покупки (`CRT-19`).
- **Гостевой checkout идёт без checkout-сессии.** Сессия оформления требует входа (шаги
  `COM-02…COM-05`); гостю достаточно контакта, email и способа получения по каждому бренду.
- **Проблема гостя — запись в историю заказа.** Тикетов поддержки ещё нет (этап 12.1), поэтому
  обращение фиксируется в таймлайне заказа с `meta.kind = GUEST_PROBLEM` и не теряется.

## 4. Заглушки

- Подтверждение email (`ACCF-02`) — этап 13.1; сейчас владение заказом доказывает magic-link.
- Тикеты поддержки — этап 12.1: `problem` пишет запись в историю заказа.
- Возврат гостем (`PUB-28`) — этап 8.1: сейчас доступны отмена до принятия и сообщение о проблеме.

## 5. Проверки

- `npm run prisma:validate` — схема валидна; миграция применена к `art_shop` и `art_shop_test`.
- `npm run test:e2e -w art-shop-backend -- test/e2e/guest-checkout.e2e-spec.ts` — 7 тестов
  (гостевой заказ и письмо, `EMAIL_REQUIRED`, трекинг по ссылке, запрос ссылки, проблема,
  `410 LINK_EXPIRED`, привязка заказов и отзыв ссылки).
- `npm run api:check` — зелёный: eslint, depcruise (0 нарушений), tsc, unit 1146, e2e 449.
- `npm run web:check` — зелёный: eslint, tsc, vitest 537.

## 6. Ограничения и риски

- Гостевой checkout не использует checkout-сессию: расчёт доставки по профилю бренда и налоги
  доступны только вошедшему. Гость видит стоимость доставки бренда по старой цене
  `Shop.shippingPriceMinor` — кандидат в этап 7.x вместе с гостевой сессией оформления.
- Письмо со ссылкой ставится в outbox после создания заказов; если постановка упала, заказ
  остаётся, а ссылку можно запросить заново через `POST /api/track/orders`.
- Ссылка живёт `GUEST_ORDER_LINK_TTL_DAYS` (14 дней); продления нет — после истечения нужна
  новая ссылка.

## 7. Следующий шаг

Цикл 7 «Исполнение заказа»: этап 7.1 «Принятие заказа, SLA, автоотмена» (§4.9.1 плана).

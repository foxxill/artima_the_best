# Программа продуктовой карты · цикл 6 · этап 6.1: гостевая корзина, mini-cart, валидация

**Дата:** 2026-12-29.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.8.1.
**Статус:** закрыт — гость собирает корзину без входа (cookie `guest_cart`), после входа она
сливается с пользовательской в пределах остатка; `GET /api/cart` отдаёт группы по брендам,
предупреждение о разделении заказа и список изменений (цена, наличие, отпуск, приостановка);
mini-cart в шапке, страница корзины со старой и новой ценой и подтверждением.

## 1. Что сделано

### 1.1 Данные

- Миграция `cart_guest_and_price_added`: `cart.GuestCart` (`tokenHash @unique`, `expiresAt`,
  `@@index([expiresAt])`), `cart.GuestCartItem`, `CartItem.priceMinorAdded` (бэкфилл из
  `priceMinorSnapshot`) и `CartItem.personalization Json?` (`ST-14`, публикация выключена).
  CHECK: `qty BETWEEN 1 AND 10`, положительные цены, непустой `tokenHash`,
  `expiresAt > createdAt`.

### 1.2 API

- **Владелец корзины** — `CartOwner`: вошедший (`Cart`) или гость по токену из cookie
  `guest_cart` (`httpOnly`, `SameSite=Lax`, срок `GUEST_SESSION_TTL_DAYS`); в БД только
  SHA-256 хеш (`cart/domain/guest-cart-token.ts`), просроченная корзина удаляется лениво.
- **`GET /api/cart`** (`OptionalAuthGuard`): `CartView` с `groups[]` (подитог, доставка,
  самовывоз, максимальный срок, `isAvailable`, `unavailableReason`), `ordersCount` и
  `ordersWarning` (`CRT-07`), `changes[]` (`PRICE_CHANGED`, `PRODUCT_GONE`, `UNAVAILABLE`,
  `SHOP_ON_VACATION`, `SHOP_CLOSING`, `SHOP_SUSPENDED`) и `requiresPriceConfirmation` (`E-04`).
  Валидация (`CRT-03`) обновляет `priceMinorSnapshot` по каталогу, `priceMinorAdded` остаётся
  ценой добавления.
- **`POST /api/cart/items`** гостю выдаёт cookie `guest_cart`; ошибки: `409 QTY_EXCEEDS_STOCK`
  (больше остатка), `410 PRODUCT_GONE` (скрыт, снят, в архиве), `410 SHOP_SUSPENDED`,
  `409 SHOP_ON_VACATION`/`SHOP_CLOSING`, `422 INVALID_QTY`.
- **`POST /api/cart/merge`** (`AuthGuard`, `CRT-05`): дубли суммируются в пределах остатка
  (`min(10, остаток, 1 для ONE_OF_A_KIND)`), недоступные позиции не переносятся, гостевая
  корзина удаляется в одной транзакции, cookie снимается.
- **`POST /api/cart/confirm-prices`** (`E-04`): `{ itemIds? }`, без списка — все позиции;
  `priceMinorAdded` становится равным снимку.
- **Checkout**: неподтверждённое изменение цены (`priceMinorAdded !== priceMinorSnapshot`)
  отклоняется `409 PRICE_CHANGED`.
- Домен: `cart-merge.ts` (`mergedQty`, `planCartMerge`, `cartItemLimit`), `guest-cart-token.ts`;
  kernel `web/guest-cart.ts` (cookie и срок жизни).

### 1.3 Web

- `MiniCartDrawer` (`NAV-04`): открывается кнопкой корзины в шапке, группы по брендам,
  подитоги, предупреждение `CRT-07`, «Перейти в корзину»/«Оформить заказ» (недоступно при
  `hasUnavailable` или `requiresPriceConfirmation`), `Escape`/`Tab`/возврат фокуса.
- `CartPage`: серверные группы, блок «Что изменилось» со старой и новой ценой и кнопкой
  «Подтвердить новые цены», «в избранное» у позиции; маршрут `/cart` доступен без входа.
- Гостевое добавление: `QuickAddButton` и `ProductPage` больше не уводят на вход; после
  входа `useAuthMutation` вызывает `POST /api/cart/merge`.

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261229115916_cart_guest_and_price_added/migration.sql`;
- `apps/api/src/shared/kernel/web/guest-cart.ts`;
- `apps/api/src/modules/cart/domain/{cart-merge.ts,cart-merge.spec.ts,guest-cart-token.ts}`;
- `apps/web/src/features/cart/{MiniCartDrawer.tsx,MiniCartDrawer.test.tsx}`;
- `docs/history/dev_stages/product-map-c6-s1.md` (этот отчёт).

Изменены: `apps/api/prisma/schema/cart.prisma`;
`cart/{index.ts,application/cart.service.ts,application/cart.service.spec.ts,
application/dto/cart.dto.ts,domain/cart.entity.ts,domain/cart.repository.ts,
infrastructure/prisma-cart.repository.ts,presentation/cart.controller.ts}`;
`orders/application/checkout.service.ts`;
`apps/api/test/{e2e/cart.e2e-spec.ts,e2e/cart-availability.e2e-spec.ts,e2e/csrf.e2e-spec.ts,
e2e/product-moderation.e2e-spec.ts,integration/cart.integration-spec.ts}`;
`apps/web/src/api/{cart.ts,cart-types.ts}`, `apps/web/src/app/{App.tsx,AppLayout.tsx,session.ts}`,
`apps/web/src/features/cart/{CartPage.tsx,CartPage.test.tsx,queries.ts}`,
`apps/web/src/features/catalog/QuickAddButton.tsx` (+ `.test.tsx`),
`apps/web/src/features/product/ProductPage.tsx`,
`apps/web/src/features/home/HomePage.test.tsx`,
`apps/web/src/app/AppLayout.a11y.test.tsx`,
`apps/web/src/features/orders/CheckoutPage.test.tsx`;
документация: `docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `docs/DEMO.md`,
`docs/TESTING.md`, `apps/web/README.md`, `docs/STATUS.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`,
`.cline/skills/artima-development/references/artima-repo-facts.md`.

## 3. Решения

- **Гостевая корзина — отдельные таблицы, а не `Cart.userId = NULL`.** `Cart.userId` остаётся
  `@unique` и обязательным, гостевая корзина живёт по хешу токена (`GuestCart.tokenHash`):
  уникальность и каскадное удаление позиций сохраняются без nullable-ключа.
- **Токен гостевой корзины — своя cookie `guest_cart`.** Она отделена от `guest_session`
  визуального поиска: у корзины свой срок и своя очистка после слияния при входе.
- **Цена добавления отделена от снимка.** `priceMinorSnapshot` обновляется валидацией (это
  текущая цена для итога и checkout), `priceMinorAdded` хранит цену добавления — по разнице
  показывается изменение (`E-04`), а checkout требует подтверждения.
- **`QTY_EXCEEDS_STOCK` вместо `OUT_OF_STOCK` в корзине.** `OUT_OF_STOCK` остаётся за резервом
  каталога на checkout; корзина отвечает своим кодом из плана этапа.
- **Скрытый товар при добавлении — `410 PRODUCT_GONE`.** Раньше корзина отвечала
  `404 VARIANT_NOT_FOUND`; теперь различает «варианта нет» и «товар больше не продаётся»
  (`SYS-02`), как карточка товара.

## 4. Заглушки

- `ST-14` (персонализация товара): поле `CartItem.personalization`/`GuestCartItem.personalization`
  есть в схеме, публикация и заказ выключены до решения `D-02`.
- Просроченные гостевые корзины удаляются лениво при чтении: отдельного воркера очистки нет
  (кандидат в `ReservationSweeper`/этап 6.3 или 14.4).

## 5. Проверки

- `npm run prisma:validate` — схема валидна; миграция `cart_guest_and_price_added` применена к
  `art_shop` и к `art_shop_test`.
- `npm run test:unit -w art-shop-backend -- src/modules/cart` — 2 файла / 28 тестов зелёные.
- `npm run test:e2e -w art-shop-backend -- test/e2e/cart.e2e-spec.ts` — 10 тестов зелёные
  (гость, слияние, изменение цены, скрытый товар).
- `npm run api:check` — зелёный: eslint, depcruise (0 нарушений), tsc, unit 1129, e2e/integration 428.
- `npm run web:check` — зелёный: eslint, tsc, vitest 528 (включая `CartPage.test.tsx` — 3,
  `MiniCartDrawer.test.tsx` — 4).

## 6. Ограничения и риски

- Гостевая корзина не переживает очистку cookie и живёт `GUEST_SESSION_TTL_DAYS` (30 дней);
  отдельного экрана «корзина с другого устройства» для гостя нет — синхронизация только у
  вошедших (серверная корзина).
- Слияние читает остатки на момент входа: если остаток изменился между чтением и транзакцией,
  количество ограничится `maxQty` из плана, а не перечитанным остатком (гонки остатков —
  этап 6.3).
- Ручной сценарий `DEMO.md` §8.26 добавлен; визуальная проверка mini-cart — на стенде.

## 7. Следующий шаг

Этап 6.2 «Checkout-сессии, доставка по брендам, налоги» (§4.8.2 плана).

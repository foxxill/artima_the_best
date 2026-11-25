# Этап 5: корзина

Корзина в БД для вошедшего пользователя, без слияния с `localStorage`. Этап 6 (checkout,
резервы, оплата) не затронут.

## Что создано

```
prisma/schema/cart.prisma
prisma/migrations/20261125175824_cart/migration.sql

src/modules/cart/
  cart.module.ts  index.ts
  domain/cart.entity.ts  domain/cart.repository.ts
  application/cart.service.ts  application/dto/cart.dto.ts
  application/cart.service.spec.ts
  infrastructure/prisma-cart.repository.ts
  presentation/cart.controller.ts

test/e2e/cart.e2e-spec.ts
test/integration/cart.integration-spec.ts

apps/web/src/api/cart.ts  apps/web/src/api/cart-types.ts
apps/web/src/features/cart/{CartPage.tsx,queries.ts,CartPage.test.tsx}
```

## Схема и миграция

`cart.Cart` (`userId @unique`) и `cart.CartItem` — как baseline §16.8, с заменой
`coverMediaIdSnapshot` → `coverUrlSnapshot`. Межмодульных FK нет: `productId`, `variantId`,
`shopId` — строковые id. Миграция создаёт таблицы, уникальность `(cartId, variantId)`, индекс
`shopId`, каскадное удаление при удалении корзины и CHECK из §9.2:

```sql
ALTER TABLE "cart"."CartItem"
  ADD CONSTRAINT "CartItem_qty_range_chk"      CHECK ("qty" BETWEEN 1 AND 10),
  ADD CONSTRAINT "CartItem_price_positive_chk" CHECK ("priceMinorSnapshot" > 0);
```

## API

Все маршруты под `AuthGuard`; гость получает `401 UNAUTHORIZED`.

| Метод | Путь | Результат |
|---|---|---|
| `GET` | `/api/cart` | `CartView`; пустая корзина — `200` с `items: []` |
| `POST` | `/api/cart/items` | `{ variantId, qty }`, увеличивает существующую позицию, `200` |
| `PATCH` | `/api/cart/items/:itemId` | `{ qty }`, точное количество, `200` |
| `DELETE` | `/api/cart/items/:itemId` | удалить позицию, `200` с корзиной |
| `DELETE` | `/api/cart` | очистить, `204` |

`CartView` содержит `currency`, `items`, `itemsTotalMinor` (по снимкам) и `hasUnavailable`.
Позиция: `id`, `productId`, `variantId`, `shopId`, `productSlug`, `shopSlug`, `shopName`,
`title`, `variantTitle`, `priceMinorSnapshot`, `qty`, `coverUrl`, `availableQty`, `isAvailable`.

Ошибки: `VARIANT_NOT_FOUND` (404 — варианта нет, товар/мастерская недоступны),
`CART_ITEM_NOT_FOUND` (404 — позиции нет или она чужая), `OUT_OF_STOCK` (409 — qty больше
доступного остатка), `INVALID_QTY` / `VALIDATION_ERROR` (422).

## Решения

1. **Снимки для рендера.** Заголовок, вариант, цена и обложка лежат в `CartItem`; checkout
   этапа 6 обязан перечитать каталог (цена → `PRICE_CHANGED`).
2. **Доступность пересчитывается при чтении.** `getCart` батчем получает варианты через
   `CatalogService.getSellableVariants` и мастерские через `ShopsService.getShopsByIds`, вычисляет
   `isAvailable` и сохраняет изменившийся флаг. Скрытый/снятый товар, неактивный вариант, скрытая
   мастерская и нехватка остатка дают `false`; позиция остаётся до удаления.
3. **Корзина не резервирует остатки.** `reservedQty` не меняется; это проверено e2e.
4. **Добавление инкрементальное.** `POST` увеличивает qty; `PATCH` задаёт точное значение.
   Лимит 10 на вариант проверяется сервисом и CHECK; параллельные добавления сериализуются
   блокировкой строки корзины (`SELECT … FOR UPDATE`).
5. **`catalog` расширен, а не обойдён.** `SellableVariant` получил `productTitle`, `productSlug`,
   `coverUrl`; cart не читает `catalog.*`/`shops.*` напрямую (MVP §4).
6. **Slug'и не дублируются в `CartItem`.** `productSlug`/`shopSlug`/`shopName` добавляются в ответ
   из публичных API; при удалённом товаре остаются `null`, снимки — для отображения.
7. **Один ответ на мутации.** `POST/PATCH/DELETE item` возвращают свежую корзину, чтобы клиент
   не делал второй запрос и не терял `hasUnavailable`.

## UI

- `ProductPage`: кнопка «В корзину» для выбранного варианта; гость перенаправляется на `/login`
  с `state.from`, после входа возвращается на карточку; ошибка показывается `ErrorBox`.
- `AppLayout`: ссылка «Корзина» для вошедших и счётчик (сумма qty).
- `/cart` под `RequireAuth`: группировка по мастерским, остатки, `−/+`, удаление, очистка,
  предупреждение о недоступных позициях и итог. Кнопка оформления отключена до этапа 6.
- `useLogin` инвалидирует `['cart']`, чтобы после смены пользователя не показать чужую корзину.

## Проверки

| Проверка | Результат |
|---|---|
| `npm run check` (API) | ✅ lint + depcruise (203 модуля, 0 нарушений) + `tsc` + **157 unit** + **70 e2e/integration** |
| `npm run web:check` | ✅ eslint + `tsc` + **18 тестов** |
| `npm run api:build` / `npm run web:build` | ✅ |
| Миграция на dev и test БД | ✅ `prisma migrate deploy` |
| e2e корзины | ✅ гость `401`; две мастерские; инкремент; лимит; остаток; скрытый товар; чужой item `404`; очистка |
| Проверка БД | ✅ CHECK qty 0/11 и цены 0; 10 параллельных добавлений дают qty 10 |
| Резервы | ✅ после добавления `reservedQty = 0` |

## Ограничения и следующие шаги

- Оформление заказа, проверка `PRICE_CHANGED`, атомарный резерв и оплата — этап 6
  (`stage6.md`).
- `CartItem` не имеет FK на товар: после удаления товара позиция остаётся и помечается
  недоступной; checkout должен её отклонить.
- Нет слияния с `localStorage`, «сохранить на потом» и общего лимита позиций: в MVP не входят.
- Свой товар в корзине пока не запрещается — это правило checkout этапа 6.
- `UserInteraction(CART)` для рекомендаций появится на этапе 7.
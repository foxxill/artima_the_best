# Демо v1 — этап 1 (Покупка)

**Статус:** закрыт · **Дата:** 24.12.2026 · **Основа:** `docs/product/demo-v1-plan.md`, раздел
«Этап 1. Покупка (без миграций)». Миграций нет.

## Цель

1. Оплата нескольких заказов одного checkout по очереди, с автопереходом к следующему.
2. Защита от повторного заказа, пока предыдущий заказ ждёт оплаты.
3. Карточка товара: выбор главного фото, срок изготовления по выбранному варианту, сброс
   состояния при переходе на другой товар.
4. Находить умным поиском новые товары, которые воркер ещё не обработал.

## Что сделано

### 1.1. Оплата нескольких заказов по очереди

- `apps/web/src/api/orders-types.ts`: в `Order` добавлен `checkoutId` (API уже возвращает его
  в `GET /api/orders` — подтверждено по `toRecord`/`toDetails`).
- Новый `apps/web/src/features/orders/nextUnpaid.ts`: `findNextUnpaidOrder` (тот же `checkoutId`,
  `PENDING_PAYMENT`, другой `id`, сортировка по `number`) и `checkoutPosition` («Заказ N из M»).
- `SbpPayPage.tsx` и `DevPayPage.tsx`: внешний компонент читает только `useParams` и рендерит
  `SbpPayView` / `DevPayView` с `key={id}`; все хуки перенесены во внутренний компонент.
  После `approve` экран запрашивает `listOrders()`, переходит к следующему неоплаченному
  заказу того же checkout (`/pay/sbp/:id` или `/dev/pay/:id`), иначе — на `/orders/:id`;
  при сбое списка — фолбэк на `/orders/:id`. `decline` ведёт на `/orders/:id` как раньше.
  Если заказов в checkout больше одного, показывается «Заказ N из M» через `useOrders()`.
- `CheckoutPage.tsx`: при `groups.length > 1` выводится уведомление «Будет создано N …,
  по одному на бренд. Они отправляются отдельно, сроки и стоимость доставки различаются»
  (склонение «заказ/заказа/заказов»).

### 1.2. Защита от повторного заказа

- `OrderRepository.findPendingByBuyerAndVariants(buyerUserId, variantIds)` и реализация в
  `PrismaOrderRepository` (`order.findFirst`, `items.some`, `status: 'PENDING_PAYMENT'`).
- `CheckoutService.checkout`: после проверки `CART_EMPTY` — `409 UNPAID_ORDER_EXISTS` с
  `details: { orderId, number }`; существующий `catch` снимает ключ идемпотентности, поэтому
  после отмены или оплаты повтор проходит.
- `CheckoutPage.tsx`: для `ApiError` с кодом `UNPAID_ORDER_EXISTS` — ссылка «Открыть
  неоплаченный заказ →» на `/orders/{orderId}` из `error.details`.
- `docs/API.md`: код внесён в реестр и описан в разделе checkout.

### 1.3. Карточка товара

- `ProductPage.tsx`: внешний компонент только с `useParams` + `key={`${shopSlug}/${productSlug}`}`;
  все хуки — в `ProductView`. Главное фото — `product.imageUrls[activeImage] ?? imageUrls[0]`,
  миниатюры рендерятся для всех `imageUrls` кнопками с `aria-label="Фото N"` и
  `aria-pressed`; срок изготовления — `selected?.leadTimeDays ?? product.leadTimeDays`.

### 1.4. Новые товары в поиске

- `TextSearchInput.withoutEmbeddingModel` (`search-result.entity.ts`).
- `PrismaSearchRepository.searchByText`: условие `NOT EXISTS` по `ProductEmbedding` для модели
  (`embedding IS NOT NULL`).
- `SearchService.searchProducts`: при наличии вектора параллельно выполняются векторный и
  текстовый запросы (последний — с `withoutEmbeddingModel`), товары без вектора идут первыми,
  затем `slice(0, limit)`; degraded-ветка без изменений.
- `docs/ARCHITECTURE.md`: строка о поиске дополнена этим поведением.

## Проверки

| Прогон | Файлов | Тестов |
|---|---|---|
| `api:check` — unit | 40 | 233 passed |
| `api:check` — e2e + integration | 17 | 121 passed |
| `web:check` — eslint, tsc, vitest | 22 | 66 passed |

`npm run api:build` и `npm run web:build` — код выхода 0. Новые тесты: `nextUnpaid.test.ts` (5),
`SbpPayPage.test.tsx` (2), `ProductPage.test.tsx` (2), сценарий в `orders-manual.e2e-spec.ts` (+1),
`search.service.spec.ts` (+1, обновлён векторный тест), `search.integration-spec.ts` (+2).

## Замечания

- В `ProductPage.test.tsx` мокируются `api/catalog`, `api/search` и `api/auth` (`getMe` → `null`),
  как в плане: `useSession` получает `getMe` через react-query, поэтому мок `api/auth` работает.
- `prisma-search.repository.ts` содержит смешанные переводы строк; вставка выполнена по номерам
  строк, SQL и отступы проверены.
- В integration-тесте поиска добавлены товары `K` (без вектора, активный магазин) и `J`
  (с вектором, скрытый магазин); ожидания существующих тестов не менялись.

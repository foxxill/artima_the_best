# Программа продуктовой карты · цикл 2 · этап 2.5: архив, удаление, страница «Продано»

**Дата:** 2026-12-28.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.4.5.
**Статус:** закрыт — черновик удаляется, товар с заказами архивируется, проданный единственный
экземпляр уходит в архив и получает публичную страницу «Продано», недоступная карточка отвечает 410.

## 1. Что сделано

### 1.1 Ошибка 410 и доменные правила

- `shared/kernel/errors/domain-error.ts`: `HTTP_STATUS.gone = 410` и фабрика `DomainError.gone`.
- `catalog/domain/product-lifecycle.ts`: `isArchiveVisible` (`ARCHIVED` + `publishedAt != null` +
  не скрыт модератором), `archivePath` (`/archive/{slug}-{id}`), `describeProductGone`
  (`reason: ARCHIVED | UNAVAILABLE`, `archiveUrl?`), `isProductSold` (`salesCount > 0`),
  `isSoldOutOneOfAKind` (правило автоархива). Unit `product-lifecycle.spec.ts` (15 тестов).

### 1.2 Порт «есть ли у товара заказы»

- kernel `shared/kernel/orders/product-orders.port.ts` (`ProductOrdersPort`).
- `OrderRepository.hasOrdersForProduct` + Prisma-реализация (`orderItem.count`).
- `orders/application/product-orders.service.ts`, глобальный `OrdersPortsModule` (подключён в
  `AppModule` рядом с `PaymentsModule`), экспорт из `orders/index.ts`; unit (2 теста).

### 1.3 Удаление черновика

- `ProductRepository`: `findById`, `delete` (ручные `StockMovement` + каскад товара), `archiveSoldOutOneOfAKind`.
- `SellerCatalogService.deleteProduct`: только `DRAFT` (`412 INVALID_STATUS_TRANSITION`), заказы →
  `409 PRODUCT_HAS_ORDERS`; после коммита `SearchProjection.remove` и `MediaService.detachProductMedia`
  (ошибки — `warn`, удаление не отменяют).
- `DELETE /api/seller/products/:id` → `204`.

### 1.4 Автоархив и 410

- `CatalogService.commit`: после `commitReservation` — `archiveSoldOutOneOfAKind` в той же транзакции.
- `getProduct`: `404` только для несуществующего товара; недоступный → `410 PRODUCT_GONE` с
  `details { productId, reason, archiveUrl?, shop }`.
- `getArchiveCard` + `GET /api/archive/:id` (`sold`, `archivePath`, бренд только активный и не скрытый).

### 1.5 Web

- `ProductUnavailable` (`SYS-02`) + `parseGoneDetails`; `ProductPage` ловит `410`.
- `ArchivePage` + `parseArchiveId`, маршрут `/archive/:slugAndId` в `App.tsx`.
- `SellerProducts`: «Удалить» у черновика с подтверждением в два шага; `useDeleteProduct`.
- Тесты: `ArchivePage.test.tsx` (5), `archiveId.test.ts` (4), PDP (+2), `SellerProducts` (+3).

## 2. Файлы

Созданы:

- `apps/api/src/shared/kernel/orders/product-orders.port.ts`;
- `apps/api/src/modules/orders/application/product-orders.service.ts` (+ `.spec.ts`), `orders-ports.module.ts`;
- `apps/api/src/modules/catalog/domain/product-lifecycle.ts` (+ `.spec.ts`);
- `apps/api/test/e2e/product-archive.e2e-spec.ts`;
- `apps/web/src/features/product/ProductUnavailable.tsx`;
- `apps/web/src/features/archive/ArchivePage.tsx`, `archiveId.ts` (+ `ArchivePage.test.tsx`, `archiveId.test.ts`);
- `docs/history/dev_stages/product-map-stage2.5.md` (этот отчёт).

Изменены: `domain-error.ts` (+ spec), `app.module.ts`, `orders/index.ts`, `order.repository.ts`,
`prisma-order.repository.ts`, `product.repository.ts`, `prisma-product.repository.ts`,
`catalog.service.ts` (+ spec), `seller-catalog.service.ts` (+ spec), `catalog.controller.ts`,
`seller-catalog.controller.ts`, `catalog/index.ts`; e2e `catalog`, `media`, `product-moderation`;
web — `api/types.ts`, `api/catalog.ts`, `api/seller.ts`, `App.tsx`, `ProductPage.tsx` (+ test),
`SellerProducts.tsx` (+ test), `seller/queries.ts`; документация — `docs/API.md`,
`docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `docs/DEMO.md`, `apps/web/README.md`,
`docs/ROADMAP.md`, `docs/STATUS.md`, `docs/product/product-map-plan-v1.md`,
`docs/history/dev_stages/README.md`.

## 3. Решения

- `410 PRODUCT_GONE` вместо `404` для недоступного товара (`SYS-02`); скрытая ветка категорий
  остаётся `404` (правило этапа 1.3). Код `PRODUCT_GONE` переиспользует этап 4.1.
- Архивная страница доступна для любого архива с витрины: `sold: true` — «Продано»,
  `sold: false` — «Больше не продаётся» (ручной архив).
- Порт «есть ли заказы» — в kernel + глобальный `OrdersPortsModule`: `catalog` не импортирует
  `orders` (иначе цикл `orders → catalog`).
- Удаление черновика удаляет его ручные `StockMovement` (`variant` — `onDelete: Restrict`);
  резервы без заказа невозможны и отсечены `PRODUCT_HAS_ORDERS`.
- Отмена оплаченного заказа автоархив не откатывает — товар возвращает `restore` бренда.
- В архивной карточке отдаётся `shop.id` — для кнопки «Подписаться» (`FollowButton`).

## 4. Заглушки

Новых заглушек нет.

## 5. Проверки

- `npm run prisma:validate` — зелёный; миграций нет (схема не менялась).
- `npm run typecheck -w art-shop-backend` — зелёный (оба tsconfig).
- `npm run test:unit -w art-shop-backend -- src/modules/catalog src/modules/orders src/shared/kernel/errors`
  — 27 файлов / 310 тестов зелёные.
- `npm run test:e2e -w art-shop-backend -- test/e2e/product-archive.e2e-spec.ts` — 7 тестов зелёные.
- `npm run test:e2e -w art-shop-backend -- test/e2e/catalog.e2e-spec.ts test/e2e/media.e2e-spec.ts test/e2e/product-moderation.e2e-spec.ts`
  — 31 тест зелёный.
- `npm run api:check` — зелёный: eslint, depcruise (463 модуля), tsc, unit, e2e/integration
  45 файлов / 308 тестов.
- `npm run web:check` — зелёный: eslint, tsc, vitest 66 файлов / 315 тестов.

## 6. Ограничения и риски

- Отмена оплаченного заказа не возвращает автоархивный товар на витрину — только `restore`.
- Похожие для архивного товара пусты, если у товара нет `ProductSearchDoc` (например, товар
  опубликован до появления проекции).
- `410` меняет поведение публичной карточки: обновлены ожидания в e2e `catalog` (3 места),
  `media` и `product-moderation`.
- Ручной сценарий `DEMO.md` §8.10 автоматикой не заменяется — в браузере не прогонялся.

## 7. Следующий шаг

Этап 3.1 плана — заявка бренда v2 и машина состояний.


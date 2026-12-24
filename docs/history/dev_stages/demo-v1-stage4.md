# Демо v1 — этап 4 (Скрытие товаров модератором)

**Статус:** закрыт · **Дата:** 24.12.2026 · **Основа:** `docs/product/demo-v1-plan.md`, раздел
«Этап 4. Скрытие товаров модератором»; ADR `docs/decisions/0003-brand-approval-and-curation.md`.
Коммиты: 4a — `04b7b77` (API и данные), 4b — этот (web, тесты, отчёт).

## Цель

Модератор может скрыть товар бренда и вернуть его: скрытый товар исчезает из каталога,
карточки, поиска и корзины, повторная публикация брендом его не возвращает. У решения есть
внутренняя причина, публичное сообщение бренду и история событий.

## Что сделано — часть 4a (API, коммит `04b7b77`)

- **Схема и миграция `20261224105921_product_moderation`**: у `Product` поля
  `moderationHiddenAt DateTime?` и `moderationNote String?`; модель `ProductModerationEvent`
  (`productId`, `action`, `internalReason?`, `publicMessage?`, `actorUserId`, `createdAt`,
  индекс `productId+createdAt`, FK на товар `onDelete: Cascade`). SQL: только `ADD COLUMN`,
  `CREATE TABLE`, индекс и FK — без `DROP`; новых значений enum нет, правило раздела 0 не
  применяется.
- **Видимость — все пять точек плана**: `listPublished` (`AND p."moderationHiddenAt" IS NULL`),
  `findSellableVariants` (`select` + `isProductAvailable`; через него корзина и checkout, их
  правки не потребовались), `CatalogService.getProduct` (404), `product-search-snapshot`
  (`isHidden = isHidden || moderationHiddenAt !== null`), `search-rebuild.mjs` (`SELECT` и bind).
  Публичные `ProductListItem` и `ProductCardResponse` поля модерации не отдают: `moderationNote`
  видит только владелец в `/seller/products`. `publish()`/`setHidden()` поля модерации не трогают.
- **Домен**: `ProductModerationAction = 'HIDE' | 'RESTORE'` и `ProductModerationEvent` в
  `product.entity.ts`; `product-moderation.ts` — `assertProductModerationNotes`: `HIDE` требует
  внутреннюю причину и сообщение (`MODERATION_REASON_REQUIRED` / `MODERATION_MESSAGE_REQUIRED`
  из этапа 3), `RESTORE` — только причину.
- **Репозиторий**: `listByShopIds`, `setModerationHidden` (условный `updateMany` по
  `moderationHiddenAt` + событие одной транзакцией; повторное скрытие и возврат дают
  `412 INVALID_STATUS_TRANSITION`), `listModerationEvents`.
- **Сервис и HTTP**: `ProductModerationService` (`list`, `getForReview`, `hide`, `restore`;
  `403 OWN_SHOP_MODERATION` для своего бренда; после записи `CatalogService.refreshSearch`).
  `AdminProductsController` (`ADMIN`/`MODERATOR`): `GET /api/admin/products?shopId=&q=&hidden=`,
  `GET /api/admin/products/:id` (товар, бренд и история), `POST /api/admin/products/:id/hide`,
  `POST /api/admin/products/:id/restore`. В `shops` добавлены `ShopRepository.findAllIds` и
  `ShopsService.listAllShopIds` — список товаров без фильтра по бренду.
- **Тесты**: unit `product-moderation.spec.ts` (4 теста на пояснения) и
  `product-moderation.service.spec.ts` (8); дополнены фикстуры `catalog.service.spec.ts`,
  `seller-catalog.service.spec.ts`, `shops.service.spec.ts`. E2E `product-moderation.e2e-spec.ts`
  (5 тестов): скрытие убирает товар из каталога, карточки (404), поиска и корзины и пишет
  `moderationNote`; список админки фильтрует по бренду, `q` и `hidden`; повторная публикация
  брендом не возвращает товар; права и валидация (`ROLE_REQUIRED`, `OWN_SHOP_MODERATION`,
  422/412, 404); `restore` возвращает товар на витрину и в корзину. В `global-setup` таблица
  `"catalog"."ProductModerationEvent"` добавлена в `TRUNCATE`.

## Что сделано — часть 4b (web, тесты, отчёт)

- **Web**: типы `ProductModerationAction/Input/Event`, `AdminProductItem/Shop/Review`, поля
  `moderationHiddenAt`/`moderationNote` в `SellerProduct`; клиенты `listAdminProducts`,
  `getAdminProduct`, `hideProduct`, `restoreProduct` в `api/admin.ts`. Общий компонент
  `ProductModerationItem` (метки «скрыт модератором»/«скрыт брендом», сообщение бренду, форма
  «Скрыть»/«Вернуть» с причиной и сообщением, раскрывающаяся история событий, инвалидация
  запросов). В `BrandReviewPage` — раздел «Товары бренда»; новая страница `AdminProductsPage`
  на `/admin/products` (поиск по названию/адресу, фильтр «только скрытые модератором»,
  ссылка на бренд); вкладка «Товары» в `AdminLayout`. В `SellerProducts` метка «скрыт
  модератором» и строка «Модератор: …», ссылка «На витрине» скрыта.
- **Тесты web**: `SellerProducts.test.tsx` — новая проверка метки и сообщения; новый
  `AdminProductsPage.test.tsx` (скрытие с причиной и сообщением, метка скрытого товара,
  применение поиска).

## Проверки

| Прогон | Результат |
|---|---|
| `api:check` — unit | 43 файла / 261 тест |
| `api:check` — e2e + integration | 20 файлов / 138 тестов |
| `web:check` — eslint, tsc, vitest | 23 файла / 70 тестов |
| `api:build`, `web:build` | код выхода 0 |
| `node --check apps/api/scripts/search-rebuild.mjs` | код выхода 0 |

Скрипты `smoke-stage1/2` и `seed-demo` в этапе не менялись и повторно не запускались.

## Замечания

- **Страница `/admin/products`.** По решению владельца при старте этапа добавлена отдельная
  вкладка «Товары» и страница со списком всех брендов; план ограничивался списком в
  `BrandReviewPage`. Ради неё у списка появились параметры `q`/`hidden`, а `GET /admin/products/:id`
  отдаёт историю событий для блока «История».
- **`moderationNote`.** Хранит публичное сообщение скрытия; `restore` очищает метку (`null`),
  текст остаётся в истории `ProductModerationEvent`. `moderationHiddenAt` — единственный
  признак скрытия: повторное скрытие или возврат не по состоянию дают `412`.
- **Поиск.** Новых колонок в `search.ProductSearchDoc` не появлялось: скрытие модератором
  приходит в существующее `isHidden`, `refreshSearch` вызывается после решения. `search:rebuild`
  для существующих документов не требовался; его SQL обновлён на будущее.
- **Документация.** Новых кодов ошибок нет — переиспользованы коды этапа 3 и общие
  (`PRODUCT_NOT_FOUND`, `INVALID_STATUS_TRANSITION`, `ROLE_REQUIRED`). Маршруты
  `/admin/products*` (и `/admin/shops*` этапа 3) в `docs/API.md` вносятся в этапе 10, как и
  запланировано. Таблица `ProductModerationEvent` в `TRUNCATE` уже добавлена — план этапа 10
  это учитывает.
- **Интерфейс.** Web-страницы проверены тестами, `web:build` и `web:check`; в браузере глазами
  не смотрели.
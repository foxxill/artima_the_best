# Программа продуктовой карты · цикл 4 · этап 4.5: подборки, метки редакции, новинки, новые бренды, директория

**Дата:** 2026-12-29.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.6.5.
**Статус:** закрыт — метка «Выбор редакции» ставится только из админки, имеет срок и ведёт на
подборку; «Новинки», «Новые бренды» и директория брендов работают на витрине; недоступный товар
автоматически убирается из подборки с письмом куратору.

## 1. Что сделано

### 1.1 Данные

- Миграция `20261228213019_editorial_selections`: enum `EditorialSelectionTarget`
  (`PRODUCT|BRAND`), `EditorialSelectionStatus` (`ACTIVE|EXPIRED|REVOKED`), таблица
  `EditorialSelection` (`targetType`, `targetId`, `collectionId?`, `status`, `expiresAt`,
  `createdByUserId`, `revokedAt?`), частичный уникальный индекс `EditorialSelection_active_uq`
  по `(targetType, targetId) WHERE status = 'ACTIVE'`, CHECK `EditorialSelection_target_chk`
  и `EditorialSelection_revoked_chk`; `Collection.curatorName` + CHECK `Collection_curator_chk`;
  `Shop.approvedAt` с бэкфиллом по журналу `ShopModerationEvent` (`APPROVE → ACTIVE`);
  шаблоны писем `editorial.selection_expired` и `editorial.collection_item_hidden`.

### 1.2 API

- **Домен** `editorial/domain/selection.entity.ts`: `resolveSelectionExpiry` (срок по умолчанию
  `EDITORIAL_SELECTION_TTL_DAYS` = 60, гипотеза `D-17`), `isSelectionActive`, `isSelectionDue`,
  `assertSelectionRevocable` (`412 INVALID_STATUS_TRANSITION`).
- **`SelectionService`** + `PrismaSelectionRepository`: админ-CRUD меток (`listAll`, `create`,
  `update`, `revoke`), `runMaintenance` — автоснятие просроченных меток (`D-17`) и автоскрытие
  недоступных товаров из подборок (`CAT-16`) с письмом куратору через outbox.
- **`EditorialMaintenanceWorker`** (`EDITORIAL_WORKER_ENABLED`, тик 60 с) — девятый воркер.
- **Админ** `GET/POST/PATCH/DELETE /api/admin/selections` (`ADMIN`/`EDITOR` + 2FA): `409
  SELECTION_ALREADY_ACTIVE`, `404 SELECTION_NOT_FOUND`, `422 SELECTION_TARGET_UNAVAILABLE`
  (скрытый товар или бренд), `404 COLLECTION_NOT_FOUND` (неизвестная подборка); `DELETE` —
  мягкое снятие (`REVOKED` + `revokedAt`).
- **Публичные метки**: `GET /api/collections/product/:productId` отдаёт `selection { expiresAt,
  collection }` рядом с `collection` (`PDP-22`); kernel-порт `EditorialLabelPort` +
  глобальный `EditorialPortsModule` даёт `editorialLabel` в плитке листинга (`CAT-08`), сбой
  порта листинг не ломает; сортировки метку не читают.
- **Подборки**: `GET /api/collections?category=` (корень или подкатегория), `coverUrl` (фото
  первого видимого товара) и `curatorName` в сводке и админ-виде.
- **`GET /api/new`** (`PUB-13`, `CAT-13`): листинг с окном публикации 30 дней, сортировка по
  умолчанию `new`, фильтры и фасеты как у `/api/listings`.
- **`GET /api/new-brands`** (`PUB-14`, `CAT-14`) и **`GET /api/brands`** (`PUB-07`, `CAT-15`):
  `BrandDirectoryService`, фильтры `category`/`city`/`new`/`q`, фасеты городов и категорий,
  мини-витрины (до 3 товаров) и значок проверки; `BrandCatalogPort` расширен методами
  `brandShowcase` и `brandCategories`, `VerificationCaseRepository` — `listVerifiedShopIds`.
- **`Shop.approvedAt`** ставится решением `APPROVE` в транзакции смены статуса
  (`ShopModerationTransitionInput.patch`).

### 1.3 Web

- **`/new`** — «Новинки»: `ListingPage` с `newOnly` (запрос `/api/new`), фильтры и сортировки
  как у листинга.
- **`NewBrandsPage`** (`/new-brands`, `PUB-14`) — бренды за 90 дней с мини-витринами; статическая
  заглушка `SectionPage` удалена.
- **`BrandsPage`** (`/brands`, `PUB-07`) — директория A–Z: поиск, фильтры по категории, городу
  и «только новые» в адресе, фасеты, карточки `BrandDirectoryCard` с превью работ и значком
  «Бренд проверен ARTIMA».
- **`SelectsPage`** (`/selects`, `PUB-15`) — обложки подборок, фильтр по категории, подпись
  куратора; **`CollectionPage`** (`/selects/:slug`, `PUB-16`) — куратор, дата, блок «Бренды
  подборки».
- **Метка «Выбор редакции»**: бейдж в `ProductTile` (`CAT-08`), метка со сроком и ссылкой на
  подборку на PDP; метка ARTIMA SELECTS переименована в «ARTIMA SELECTS · {подборка}».
- **Админка**: `SelectionsPage` (`/admin/selections`, `ADM-26`) — постановка метки на товар
  (поиск) или бренд, подборка, срок, снятие; вкладка «Метки редакции»; поле «Автор-куратор» в
  `CollectionsPage`.

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261228213019_editorial_selections/migration.sql`;
- `apps/api/src/modules/editorial/domain/selection.entity.ts` (+ `.spec.ts`),
  `domain/selection.repository.ts`;
- `apps/api/src/modules/editorial/infrastructure/prisma-selection.repository.ts`;
- `apps/api/src/modules/editorial/application/selection.service.ts` (+ `.spec.ts`),
  `application/editorial-label.service.ts` (+ `.spec.ts`),
  `application/editorial-maintenance.worker.ts` (+ `.spec.ts`),
  `application/dto/selection.dto.ts`;
- `apps/api/src/modules/editorial/presentation/admin-selections.controller.ts`,
  `editorial-ports.module.ts`;
- `apps/api/src/shared/kernel/editorial/editorial-label.port.ts`;
- `apps/api/src/modules/shops/application/brand-directory.service.ts` (+ `.spec.ts`),
  `application/dto/brand-directory.dto.ts`, `presentation/new-brands.controller.ts`;
- `apps/api/test/e2e/editorial-selections.e2e-spec.ts`;
- `apps/web/src/features/shop/BrandDirectoryCard.tsx`, `NewBrandsPage.tsx` (+ `.test.tsx`);
- `apps/web/src/features/admin/SelectionsPage.tsx` (+ `.test.tsx`);
- `docs/history/dev_stages/product-map-stage4.5.md` (этот отчёт).

Изменены: `apps/api/prisma/schema/editorial.prisma`, `shops.prisma`,
`modules/editorial/{editorial.module.ts,index.ts,application/editorial.service.ts (+ .spec.ts),
application/dto/collection.dto.ts,domain/collection.entity.ts,
infrastructure/prisma-collection.repository.ts,presentation/collections.controller.ts}`,
`modules/catalog/{application/catalog.service.ts (+ .spec.ts),application/brand-catalog.service.ts,
domain/product.entity.ts,domain/product.repository.ts,infrastructure/prisma-product.repository.ts,
presentation/catalog.controller.ts}`, `modules/shops/{shops.module.ts,index.ts,
application/shops.service.ts,application/shop-moderation.service.ts,domain/shop.entity.ts,
domain/shop.repository.ts,domain/verification.repository.ts,
infrastructure/prisma-shop.repository.ts,infrastructure/prisma-verification-case.repository.ts,
presentation/brands.controller.ts}`, `modules/notifications/domain/notification-event.entity.ts`,
`shared/kernel/config/index.ts`, `shared/kernel/catalog/brand-catalog.port.ts`, `app.module.ts`,
`test/global-setup.ts`, `test/e2e/collections.e2e-spec.ts`, `apps/api/.env.example`;
`apps/web/src/api/{types.ts,collections.ts,brands.ts,catalog.ts}`,
`features/catalog/{queries.ts,ListingPage.tsx,ProductTile.tsx,ProductGrid.test.tsx}`,
`features/shop/{BrandsPage.tsx,BrandsPage.test.tsx}`, `features/selects/{SelectsPage.tsx,
CollectionPage.tsx}` (+ тесты), `features/product/ProductPage.tsx` (+ тест),
`features/admin/{CollectionsPage.tsx,AdminLayout.tsx}` (+ тест), `features/static/{StaticPages.tsx,
sections.ts}`, `features/home/PromoBanners.tsx`, `app/App.tsx`;
документация: `docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`,
`docs/DEMO.md`, `docs/STATUS.md`, `docs/product/product-map-plan-v1.md`,
`docs/history/dev_stages/README.md`, `apps/web/README.md`.

## 3. Решения

- **Метка — отдельная таблица, а не поле товара.** `EditorialSelection` хранит объект
  (`PRODUCT|BRAND`), срок, автора и подборку; активная метка на объект одна (частичный
  уникальный индекс), история снятий остаётся (`EXPIRED`/`REVOKED`). Метка не продаётся: поля
  «источник»/«оплата» не вводились, сортировки листинга её не читают.
- **Снятие метки — мягкое.** `DELETE /api/admin/selections/:id` переводит метку в `REVOKED` с
  датой и возвращает запись: история ротации сохраняется, повторное снятие — `412`.
- **Метка в плитке — через kernel-порт.** `catalog` не может импортировать `editorial` (цикл
  `editorial → catalog`), поэтому введён `EditorialLabelPort` с глобальным
  `EditorialPortsModule` — по образцу `CatalogPortsModule`. Сбой порта листинг не ломает.
- **Срок проверяется на чтении.** Истёкшая метка не показывается сразу, не дожидаясь тика
  воркера; воркер переводит её в `EXPIRED` и ставит письмо автору (`D-17`).
- **`CAT-16` — удаление из состава, а не флаг.** Воркер убирает недоступный товар из
  `CollectionItem` (позиции схлопываются) и пишет куратору подборки; скрытый товар и раньше не
  показывался публике, теперь он не занимает место в подборке.
- **«Новые бренды» — по `Shop.approvedAt`.** Поле ставится решением `APPROVE` в транзакции
  смены статуса и не сбрасывается отпуском/приостановкой; бэкфилл — по журналу модерации.
- **Директория брендов — в `shops`.** Категории и мини-витрины приходят через расширенный
  `BrandCatalogPort` (`brandShowcase`, `brandCategories`), значок проверки — батчем из
  `VerificationCaseRepository.listVerifiedShopIds`: `shops` не читает схему `catalog`.
- **Фильтр подборок по категории — по дереву категорий.** `editorial` берёт дерево через
  `catalog.listCategories()` и сопоставляет лист товара с корнем/подкатегорией; «темы» подборок
  не вводились — модели тем в этом этапе нет.

## 4. Заглушки

- «Темы» подборок (`PUB-15`: «фильтр по темам и категориям») — фильтр только по категории:
  отдельной сущности темы в схеме нет, она появится вместе с редакционным workflow (этап 11.2).
- Письма редакции уходят в файловый транспорт (`ST-01`, `MAIL_TRANSPORT=file`) — как и
  остальные письма до решения `D-09`.
- Срок метки 60 дней — гипотеза до решения `D-17` (`EDITORIAL_SELECTION_TTL_DAYS`).
- «Продвижение» и платные слоты не появляются (вне программы, `D-14`).

## 5. Проверки

- `npm run prisma:validate` — схема валидна; миграция `editorial_selections` применена
  (`prisma migrate deploy`), клиент перегенерирован.
- `npm run api:check` — зелёный: eslint, depcruise, tsc (+ test tsconfig), unit 103 файла /
  987 тестов (включая `selection.entity.spec.ts` — 5, `selection.service.spec.ts` — 13,
  `editorial-label.service.spec.ts` — 4, `editorial-maintenance.worker.spec.ts` — 3,
  `brand-directory.service.spec.ts` — 5), e2e/integration 56 файлов / 388 тестов (включая
  `editorial-selections.e2e-spec.ts` — 9).
- `npm run web:check` — зелёный: eslint, tsc, vitest 100 файлов / 470 тестов (включая
  `BrandsPage.test.tsx` — 2, `NewBrandsPage.test.tsx` — 2, `SelectionsPage.test.tsx` — 3,
  `SelectsPage.test.tsx` — 3, `CollectionPage.test.tsx` — 3, `ProductGrid.test.tsx` — 5,
  `ProductPage.test.tsx` — 27).

## 6. Ограничения и риски

- Воркер редакции в тестах вызывается напрямую (`SelectionService.runMaintenance`): тик по
  таймеру в e2e не проверяется, как и у остальных воркеров.
- Фильтр подборок по категории читает все опубликованные подборки и их состав: при большом
  числе подборок понадобится проекция (сейчас подборок десятки).
- Директория брендов отдаёт все витринные бренды одним ответом без пагинации: при сотнях
  брендов понадобится курсор.
- Ручной сценарий `DEMO.md` §8.20 автоматикой не заменяется — в браузере не прогонялся.

## 7. Следующий шаг

Этап 4.6 плана — «Главная и витринные слоты» (цикл 4 «Витрина и discovery»).

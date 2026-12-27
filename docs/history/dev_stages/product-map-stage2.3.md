# Программа продуктовой карты · цикл 2 · этап 2.3: очередь ручной модерации и причины по полям

**Дата:** 2026-12-28.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.4.3.
**Статус:** закрыт — товары бренда проходят автопроверку и, при риске или в первых 10 товарах,
попадают в очередь модератора; решения пишутся с причинами из словаря и письмом бренду.

## 1. Что сделано

### 1.1 Схема и миграция (`moderation_queue`)

- `ProductReviewState` + `PENDING` и `IN_REVIEW`; `Product.reviewDeadlineAt` с CHECK
  `Product_review_deadline_chk` (дата только у состояний очереди) и индексом
  `(reviewState, submittedAt)`.
- `ProductModerationEvent` + `decisionCode`, `fieldReasons Json @default("{}")`, `scope`
  (`PRODUCT`) и `policyVersion`, индекс `(action, createdAt)`.
- `catalog.ModerationReason` — словарь причин решений (`code`, `label`, `field`); базовый
  набор из 11 кодов заводит миграция. Админки словаря пока нет.
- Шаблоны писем `moderation.changes_requested` и `moderation.hidden` (данные, ADR-0010);
  типы событий добавлены в реестр служебных (не показываются в настройках пользователя).

### 1.2 Домен

- `catalog/domain/moderation-queue.ts`:
  - `moderationRisk` / `requiresManualReview`: `HIGH` — слаг риск-категории в пути
    (`MODERATION_RISK_CATEGORY_SLUGS`), `NEW_SHOP` — первые `MODERATION_NEW_SHOP_LIMIT` (10)
    проверенных товаров бренда, иначе `LOW` (эвристика `AI-A02`);
  - `nextReviewState`: `take` PENDING→IN_REVIEW, `approve` PENDING|IN_REVIEW→AUTO_REVIEW,
    `request-changes`→CHANGES_REQUESTED, `hide` из очереди→CHANGES_REQUESTED,
    `escalate` — только событие; недопустимый переход → `412 INVALID_STATUS_TRANSITION`;
  - `assertDecisionReasons`: причины только из словаря (`422 MODERATION_REASON_REQUIRED`,
    `422 MODERATION_REASON_UNKNOWN`), обязательны для `request-changes` и `hide`;
  - `assertPublishAllowed` — мягкий гейт публикации; `reviewDeadline` — срок решения в часах.
- Unit `moderation-queue.spec.ts` (13 тестов).

### 1.3 API и сервисы

- `POST /api/seller/products/:id/submit`: после автопроверки — `CHANGES_REQUESTED` при
  замечаниях, иначе `PENDING` (риск) или `AUTO_REVIEW`; ставится `reviewDeadlineAt`.
  Та же логика при существенной правке опубликованного товара.
- Мягкий гейт: `publish` и отложенная публикация закрыты при `PENDING`/`IN_REVIEW`
  (`412 MODERATION_REQUIRED`) и `CHANGES_REQUESTED` (`422 QUALITY_CHANGES_REQUIRED` с
  замечаниями); `NONE`/`AUTO_REVIEW` публикуются как раньше.
- `GET /api/admin/moderation/products?state=&risk=&age=&shopId=` (роли `ADMIN`/`MODERATOR`,
  сортировка: риск, затем возраст) и `GET …/reasons`; решения
  `POST …/:id/take|approve|request-changes|hide|escalate` с телом
  `{ decisionCode?, fieldReasons?, internalReason?, publicMessage? }`.
- Каждое решение пишет событие (`scope = PRODUCT`, `policyVersion = v1`) и возвращает
  карточку `{ product, shop, events }`; `request-changes`/`hide` ставят письмо бренду в
  outbox через kernel-порт `NotificationQueue` (`ShopsService.getOwnerEmails` — новый
  публичный метод `shops`).
- Seller-ответ дополнительно отдаёт `moderationFieldReasons` — причины последнего решения
  по полям (для экрана «Требует исправлений»).
- e2e `product-moderation-queue.e2e-spec.ts` (4 теста): `PENDING` + `412` на публикации,
  `take`/`request-changes` с `422`/`412` и письмом, скрытие из очереди, лимит 10 товаров,
  риск-категория, сортировка и фильтры `state`/`age`.

### 1.4 Web

- `/admin/moderation/products` (`ModerationQueuePage`): фильтры по состоянию и риску,
  риск-бейдж и ссылка на карточку; вкладка «Очередь модерации» в `AdminLayout`.
- `/admin/moderation/products/:id` (`ModerationProductPage`): фото, описание, замечания
  автопроверки, словарь причин (код + причины по полям), пять решений и история событий.
- `/seller/changes` (`SellerChangesPage`): товары `CHANGES_REQUESTED` с причинами по полям
  и повторной подачей; ссылка «Исправления» в `SellerNav`.
- `api/types.ts` и `api/admin.ts`/`api/seller.ts`: типы решений, `listModerationQueue`,
  `listModerationReasons`, `decideModeration`, `submitProduct`; тесты обоих экранов.

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261227214155_moderation_queue/migration.sql`;
- `apps/api/src/modules/catalog/domain/moderation-queue.ts` (+ spec),
  `domain/moderation-reason.repository.ts`, `infrastructure/prisma-moderation-reason.repository.ts`,
  `presentation/admin-moderation.controller.ts`;
- `apps/api/test/e2e/product-moderation-queue.e2e-spec.ts`;
- `apps/web/src/features/admin/ModerationQueuePage.tsx` (+ test),
  `ModerationProductPage.tsx`, `features/seller/SellerChangesPage.tsx` (+ test);
- `docs/history/dev_stages/product-map-stage2.3.md` (этот отчёт).

Изменены: `catalog.prisma`, `product.entity.ts`, `product.repository.ts`,
`prisma-product.repository.ts`, `product-moderation.service.ts` (+ spec), `product-review.service.ts`,
`seller-catalog.service.ts` (+ spec), `dto/product-moderation.dto.ts`, `catalog.module.ts`,
`catalog/index.ts`, `shops.service.ts`, `shared/kernel/config/index.ts`,
`notifications/domain/notification-event.entity.ts`, e2e `product-quality` (очередь выключена
переменными); web — `api/types.ts`, `api/admin.ts`, `api/seller.ts`, `features/seller/queries.ts`,
`SellerNav.tsx`, `features/admin/AdminLayout.tsx`, `ProductModerationItem.tsx`, `app/App.tsx`;
документация — `docs/API.md`, `docs/DATA-MODEL.md`, `docs/TESTING.md`, `docs/DEPLOYMENT.md`,
`apps/api/.env.example`, `docs/ROADMAP.md`, `docs/STATUS.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`.

## 3. Тесты и проверки

- `npm run api:check` — зелёный: eslint, depcruise, `tsc` (оба конфига), unit 74 файла /
  617 тестов, e2e+integration 43 файла / 294 теста.
- `npm run web:check` — зелёный: eslint, `tsc` (оба конфига), vitest 62 файла / 276 тестов.
- Миграция применена к dev- и test-базе (`prisma migrate deploy`).

## 4. Решения и границы

- Выбран мягкий гейт: ручная модерация не ломает существующий поток публикации; товары
  без подачи (`NONE`) и прошедшие автопроверку публикуются как раньше.
- `approve` не публикует товар: он снимает блокировку, публикует бренд (или отложенный
  воркер), поэтому текущая опубликованная версия остаётся на витрине до решения.
- Причины — данные (`ModerationReason`), а не enum; для `request-changes`/`hide` причина
  обязательна, `approve`/`take`/`escalate` — без причины.
- Служебные письма модерации не показываются в настройках каналов пользователя.
- Вне этапа: админка словаря причин, аудит T&S и четыре глаза (этап 10.5), аппеляции
  (этап 10.2), реальная аналитика риска (`AI-A02` — эвристика).

## 5. Что дальше

Этап 2.4 плана — варианты до трёх осей и фото по варианту: `ProductVariant.axisValues`,
SKU в бренде, `ProductImage.variantId`, валидация комбинаций (`422 VARIANT_CONFLICT`) и
редактор вариантов в кабинете бренда.


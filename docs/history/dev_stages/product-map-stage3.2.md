# Программа продуктовой карты · цикл 3 · этап 3.2: очередь заявок, чек-лист, Brand 360

**Дата:** 2026-12-28.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.5.2.
**Статус:** закрыт — у куратора появились очередь заявок с фильтрами и назначением, решение с
чек-листом из 8 критериев и причиной из словаря, письмо о решении и Brand 360 с внутренними
заметками staff.

## 1. Что сделано

### 1.1 Схема и миграция

- Миграция `application_queue_review`: `BrandApplication.curatorUserId` (+ индекс),
  `ShopModerationEvent.reasonCode` и `checklist` (CHECK — JSON-объект), словарь
  `shops.ApplicationReason` (9 причин с сидом), `shops.BrandNote` (CHECK непустого `body`),
  `shops.OnboardingChecklist` (`shopId @unique`, `steps` — JSON-массив, CHECK), шаблон письма
  `application.decision` (`displayName`, `brandName`, `decisionTitle`, `publicMessage`, `link`,
  `webUrl`). Enum не менялись — одна миграция.

### 1.2 Домен

- `shops/domain/application-checklist.ts`: 8 критериев PRODUCT_MAP §4.1 (`visualQuality` —
  неблокирующий), `assertChecklistComplete` (`422 CHECKLIST_INCOMPLETE`),
  `assertChecklistAllowsApprove` (`422 CHECKLIST_BLOCKED`), `parseChecklist`.
- `shops/domain/application-risk.ts`: `HIGH` при флагах `RISK_CATEGORY` (риск-категория из
  `MODERATION_RISK_CATEGORY_SLUGS`) и `REAPPLY` (была отклонённая заявка), иначе `LOW`.
- `shops/domain/onboarding-checklist.ts`: 9 шагов PRODUCT_MAP §4.2, `createOnboardingSteps`,
  `parseOnboardingSteps`.
- `application-stage.ts` += `APPLICATION_DECISION_ACTIONS`, `APPLICATION_DECISION_TITLES`;
  `shop-moderation.ts`: `assertModerationNotes` принимает `reasonCode` как внутреннюю причину.

### 1.3 Порты и API

- Kernel-порты: `BrandCatalogPort` (сводка товаров бренда), `CategoryLookupPort` (названия и
  риск-категории заявки) — реализации в `catalog`, глобальный `CatalogPortsModule`;
  `BrandOrdersPort` (сводка заказов) — реализация в `orders`, `OrdersPortsModule`.
  `ProductRepository.countByShop` — groupBy по статусам и скрытые модератором.
- `ApplicationReviewService`: `GET /api/admin/applications?stage=&risk=&curator=`,
  `GET /api/admin/applications/reasons`, `GET /api/admin/applications/:id`,
  `POST …/:id/assign`, `POST …/:id/decision`.
- `Brand360Service`: `GET /api/admin/brands/:id`, `POST /api/admin/brands/:id/notes`.
- `ShopModerationService.decide`: пишет `reasonCode` и `checklist` в событие, на `APPROVE`
  идемпотентно создаёт онбординг-чек-лист, на четырёх решениях заявки ставит письмо
  `application.decision` в outbox (одно место для обоих эндпоинтов).
- Ошибки: `CHECKLIST_INCOMPLETE`, `CHECKLIST_BLOCKED`, `APPLICATION_REASON_UNKNOWN`,
  `ASSIGNEE_NOT_STAFF`; переиспользованы `MODERATION_REASON_REQUIRED`,
  `MODERATION_MESSAGE_REQUIRED`, `APPLICATION_NOT_FOUND`, `INVALID_STATUS_TRANSITION`,
  `OWN_SHOP_MODERATION`, `ACCOUNT_NOT_FOUND`.

### 1.4 Web

- `ApplicationQueuePage` (`/admin/applications`, ADM-02): фильтры этапа, риска и куратора,
  возраст заявки, категории, риск-бейджи, «Взять в работу».
- `BrandReviewPage` (`/admin/applications/:id`, ADM-03): блоки заявки (`ApplicationDetails`),
  переписка, чек-лист, причина из словаря (фильтруется по действию), шаблоны сообщения
  (`applicationTemplates.ts`), срок повторной подачи, история решений (`BrandEventItem`),
  заметки (`BrandNotesSection`).
- `Brand360Page` (`/admin/brands/:id`, ADM-05): профиль, заявка, онбординг-чек-лист, сводка
  товаров и заказов, история решений, заметки, действия `SUSPEND`/`REINSTATE`/`RECHECK`.
- Вкладка «Заявки» в `AdminLayout`, `/admin/brands` ведёт на очередь; `BrandQueuePage` удалён.
- Тесты: `ApplicationQueuePage.test.tsx` (3), `BrandReviewPage.test.tsx` (3),
  `Brand360Page.test.tsx` (2).

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261228040000_application_queue_review/migration.sql`;
- `apps/api/src/modules/shops/domain/application-checklist.ts` (+ `.spec.ts`),
  `application-risk.ts` (+ `.spec.ts`), `onboarding-checklist.ts` (+ `.spec.ts`),
  `application-reason.repository.ts`, `brand-note.entity.ts`, `brand-note.repository.ts`,
  `onboarding-checklist.entity.ts`, `onboarding-checklist.repository.ts`;
- `apps/api/src/modules/shops/infrastructure/prisma-application-reason.repository.ts`,
  `prisma-brand-note.repository.ts`, `prisma-onboarding-checklist.repository.ts`;
- `apps/api/src/modules/shops/application/application-review.service.ts`, `brand-360.service.ts`,
  `dto/application-review.dto.ts`;
- `apps/api/src/modules/shops/presentation/admin-applications.controller.ts`,
  `admin-brands.controller.ts`;
- `apps/api/src/shared/kernel/catalog/brand-catalog.port.ts`, `category-lookup.port.ts`,
  `apps/api/src/shared/kernel/orders/brand-orders.port.ts`;
- `apps/api/src/modules/catalog/application/brand-catalog.service.ts`,
  `category-lookup.service.ts`, `apps/api/src/modules/catalog/catalog-ports.module.ts`;
- `apps/api/src/modules/orders/application/brand-orders.service.ts`;
- `apps/api/test/e2e/brand-application-queue.e2e-spec.ts`;
- `apps/web/src/features/admin/ApplicationQueuePage.tsx` (+ `.test.tsx`),
  `Brand360Page.tsx` (+ `.test.tsx`), `ApplicationDetails.tsx`, `BrandEventItem.tsx`,
  `BrandNotesSection.tsx`, `applicationTemplates.ts`;
- `docs/history/dev_stages/product-map-stage3.2.md` (этот отчёт).

Изменены: `prisma/schema/shops.prisma`, `shops.module.ts`, `shop-moderation.service.ts`,
`brand-application.service.ts`, `application.entity.ts`, `application.repository.ts`,
`application-stage.ts`, `shop-moderation.ts`, `shop.entity.ts`, `prisma-application.repository.ts`,
`prisma-shop.repository.ts`, `brand-application.service.spec.ts`; `catalog.module.ts`,
`catalog/index.ts`, `product.repository.ts`, `prisma-product.repository.ts`,
`moderation-queue.ts`; `orders-ports.module.ts`; `notifications/domain/notification-event.entity.ts`;
`identity/index.ts`; `app.module.ts`; `test/global-setup.ts`; web — `api/types.ts`, `api/admin.ts`,
`app/App.tsx`, `features/admin/AdminLayout.tsx`, `features/admin/BrandReviewPage.tsx` (переписан),
`features/seller/ApplicationStatus.test.tsx`, `BrandApplicationForm.test.tsx`; документация —
`docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `docs/DEMO.md`, `docs/STATUS.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`, `apps/web/README.md`.

## 3. Решения

- Риск заявки вычисляемый (`RISK_CATEGORY`, `REAPPLY`), а не хранимый: не требует поля в форме
  решения и меняется вместе с конфигом риск-категорий.
- Чек-лист — 8 критериев карты §4.1 (в плане перечислено 6); `visualQuality` не блокирует
  одобрение. Хранится в `ShopModerationEvent.checklist` — история по каждому решению.
- Онбординг-чек-лист создаётся уже в 3.2 (минимальная таблица с 9 шагами §4.2), API и прогресс —
  этап 3.3.
- Словарь причин — таблица `shops.ApplicationReason` (как `ModerationReason` в 2.3); в новом
  эндпоинте `reasonCode` обязателен и проверяется на действие, `internalReason` — комментарий.
  Старый `POST /api/admin/shops/:id/decision` остаётся для жизненного цикла и обратной
  совместимости (чек-лист и словарь там необязательны).
- Письмо `application.decision` ставится в outbox в `ShopModerationService.decide` — одно место
  для обоих эндпоинтов; ключ идемпотентности привязан к заявке и времени решения.
- Brand 360 отдаёт только то, что есть: финансы, здоровье и команда появятся с этапами 9, 10.3
  и 3.4 (пустых секций нет).
- Маршруты web: `/admin/applications` (ADM-02), `/admin/applications/:id` (ADM-03),
  `/admin/brands/:id` (ADM-05); `/admin/brands` редиректит на очередь заявок.

## 4. Заглушки

Новых заглушек нет. `ST-03` (KYC) и `ST-01` (e-mail через `FileMailSender`) остаются как были.

## 5. Проверки

- `npm run prisma:validate` — зелёный; миграция `application_queue_review` применена
  (`migrate deploy`), клиент сгенерирован, `migrate status` — «Database schema is up to date».
- `npm run test:unit -w art-shop-backend -- src/modules/shops` — 8 файлов / 92 теста зелёные.
- `npm run test:e2e -w art-shop-backend -- test/e2e/brand-application-queue.e2e-spec.ts` —
  7 тестов зелёные; `brand-application.e2e-spec.ts` и `brand-approval.e2e-spec.ts` — 16 тестов
  зелёные.
- `npm run api:check` — зелёный: eslint, depcruise, tsc, unit, e2e/integration 47 файлов /
  323 теста.
- `npm run web:check` — зелёный: eslint, tsc, vitest 72 файла / 333 теста.

## 6. Ограничения и риски

- Категории заявки по-прежнему хранятся как id без проверки существования при подаче; в очереди
  и Brand 360 неизвестные id просто не показываются (`CategoryLookupPort`).
- Портфолио в карточке рассмотрения показывается текстом (фото — только в мастере заявки):
  API заявки не отдаёт публичных URL по `mediaId`.
- Финансы, здоровье бренда и команда в Brand 360 не отдаются — этапы 9, 10.3, 3.4.
- Ручной сценарий `DEMO.md` §8.12 автоматикой не заменяется — в браузере не прогонялся.
- Миграция названа `20261228040000_application_queue_review`, чтобы идти после
  `shop_status_waitlisted`; на dev-базе применена с нуля.

## 7. Следующий шаг

Этап 3.3 плана — онбординг, KYC-порт, договор, go-live.


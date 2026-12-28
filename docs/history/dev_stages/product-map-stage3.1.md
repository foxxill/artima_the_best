# Программа продуктовой карты · цикл 3 · этап 3.1: заявка бренда v2 и машина состояний

**Дата:** 2026-12-28.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.5.1.
**Статус:** закрыт — заявка стала многошаговым мастером с автосохранением, получила машину
стадий, переписку и публичный статус по токену из письма; решения куратора двигают стадию
заявки вместе со статусом бренда.

## 1. Что сделано

### 1.1 Схема и миграции

- Миграция `brand_application_v2`: `ApplicationStage` (`DRAFT…WITHDRAWN`),
  `ApplicationMessageAuthor` (`APPLICANT|CURATOR|SYSTEM`), новая `shops.BrandApplication`
  (`id`, `stage`, `draftPayload`, `submittedPayload`, `brandName`, `contactEmail`, `categoryIds`,
  `priceFromMinor/priceToMinor`, `publicTokenHash`, `submittedAt`, `decisionAt`, `reapplyAfter`,
  `waitlistReason`, `reviewMessage`), `shops.ApplicationMessage`; частичный уникальный индекс
  «одна активная заявка на бренд», CHECK стадий, денег, JSON-блоков и непустого сообщения;
  перенос старых плоских заявок в `submittedPayload` (стадия — из `Shop.status`), шаблон письма
  `application.submitted`.
- Миграция `shop_status_waitlisted` (отдельная, правило §0.6): `ShopStatus` += `WAITLISTED`.

### 1.2 Домен

- `shops/domain/application-stage.ts`: машина `SUBMIT/RESUBMIT/WITHDRAW/TAKE/REQUEST_CHANGES/
  APPROVE/REJECT/WAITLIST`, `computeReapplyAfter` (90 дней по умолчанию), `assertCanReapply`
  (`409 REAPPLY_TOO_EARLY`), `shopStatusForStage`, `isActiveStage`; unit `application-stage.spec.ts`
  (23 теста).
- `shops/domain/application.entity.ts`, `application.repository.ts`; `shop-moderation.ts` +=
  `WAITLIST` и `WITHDRAW` (бренд), `WAITLIST` требует публичное сообщение.

### 1.3 Приложение и API

- `BrandApplicationService`: `getMyApplication`, `getForShop`, `saveDraft`, `submit`, `withdraw`,
  `postMessage`, `getPublicByToken`, `applyDecision`; `422 APPLICATION_INCOMPLETE` с
  `details.missing`, `409 APPLICATION_ALREADY_SUBMITTED`, `404 APPLICATION_NOT_FOUND`,
  `404 APPLICATION_TOKEN_INVALID`.
- `PUT /api/shops/me/application/draft`, `POST …/submit`, `POST …/withdraw`, `POST …/messages`,
  `GET /api/applications/:token` (без входа); старый `POST /api/shops/me/application` удалён.
- `ShopModerationService.decide`: `APPROVE/REQUEST_CHANGES/REJECT/WAITLIST` в одной транзакции
  двигают стадию заявки, пишут сообщение куратора и ставят `decisionAt`/`reapplyAfter`
  (`reapplyAfterDays`, по умолчанию 90)/`waitlistReason`.
- Письмо `application.submitted` через kernel-порт `NotificationQueue` (ссылка
  `/for-brands/application/{token}`, в БД — sha256); `MediaService.syncApplicationMedia` /
  `detachApplicationMedia` (ownerType `APPLICATION`).

### 1.4 Web

- `BrandApplicationForm` — мастер из 10 шагов с автосохранением (debounce 1.5 с), загрузкой фото
  портфолио и переходом к шагу с незаполненным полем по `422 APPLICATION_INCOMPLETE`.
- `ApplicationStatus` — стадия, сообщение куратора, лист ожидания, срок повторной подачи,
  переписка, отправка сообщения и отзыв заявки; `SellerPage` показывает статус и мастер по стадии.
- `PublicApplicationPage` + маршрут `/for-brands/application/:token` (PUB-26, без входа).
- `BrandReviewPage`/`BrandQueuePage` — блоки заявки v2, действие «В лист ожидания», срок
  повторной подачи при отказе.
- Тесты: `BrandApplicationForm.test.tsx` (4), `ApplicationStatus.test.tsx` (4),
  `PublicApplicationPage.test.tsx` (2).

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261228033203_brand_application_v2/migration.sql`,
  `apps/api/prisma/migrations/20261228033210_shop_status_waitlisted/migration.sql`;
- `apps/api/src/modules/shops/domain/application.entity.ts`, `application-stage.ts` (+ `.spec.ts`),
  `application.repository.ts`;
- `apps/api/src/modules/shops/infrastructure/prisma-application.repository.ts`;
- `apps/api/src/modules/shops/application/brand-application.service.ts` (+ `.spec.ts`);
- `apps/api/src/modules/shops/presentation/brand-application.controller.ts`,
  `public-applications.controller.ts`;
- `apps/api/test/e2e/brand-application.e2e-spec.ts`;
- `apps/web/src/features/seller/applicationPayload.ts`, `ApplicationSteps.tsx`,
  `ApplicationStatus.tsx` (+ `.test.tsx`), `BrandApplicationForm.test.tsx`;
- `apps/web/src/features/shop/PublicApplicationPage.tsx` (+ `.test.tsx`);
- `docs/history/dev_stages/product-map-stage3.1.md` (этот отчёт).

Изменены: `prisma/schema/shops.prisma`, `shops.module.ts`, `shops.controller.ts`,
`admin-shops.controller.ts`, `shop-moderation.service.ts`, `shop-moderation.ts` (+ spec),
`shop.entity.ts`, `shop.repository.ts`, `prisma-shop.repository.ts`, `shops.service.spec.ts`,
`brand-application.dto.ts`; `media/domain/media.entity.ts`, `media.service.ts`;
`notifications/domain/notification-event.entity.ts`; `test/global-setup.ts`,
`test/e2e/brand-approval.e2e-spec.ts`; web — `api/types.ts`, `api/shops.ts`,
`seller/queries.ts`, `seller/labels.ts`, `seller/SellerPage.tsx`, `seller/BrandApplicationForm.tsx`,
`admin/BrandReviewPage.tsx`, `admin/BrandQueuePage.tsx`, `app/App.tsx`; документация —
`docs/API.md`, `docs/DATA-MODEL.md`, `docs/DEMO.md`, `docs/TESTING.md`, `docs/STATUS.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`.

## 3. Решения

- Заявка — история, а не одна строка: активная одна на бренд (частичный уникальный индекс),
  после `REJECTED` новая доступна по `reapplyAfter`, после `WITHDRAWN` — сразу.
- `ShopStatus` получил `WAITLISTED` отдельной миграцией: очередь `?status=PENDING_REVIEW` не
  смешивает лист ожидания с очередью.
- Решения куратора в 3.1 идут через существующий `POST /api/admin/shops/:id/decision`
  (`+WAITLIST`, `+reapplyAfterDays`) и синхронизируют стадию заявки; очередь заявок, чек-лист и
  Brand 360 — этап 3.2.
- `draftPayload` не валидируется полностью (автосохранение не должно падать), полноту проверяет
  `submit` (`422 APPLICATION_INCOMPLETE`); снимок поданной заявки — `submittedPayload`.
- Публичная ссылка `/for-brands/application/{token}`: в БД только sha256, письмо уходит через
  outbox в транзакции подачи.
- Портфолио привязывается к заявке через `MediaUsage` с `ownerType = 'APPLICATION'` (схема
  `media` не менялась — `ownerType` строка).
- `returnPolicy` больше не приходит из заявки: политика возврата — поле настроек бренда
  (STF-37, этап 3.3), в заявке остаётся согласие со стандартом возвратов.

## 4. Заглушки

Новых заглушек нет.

## 5. Проверки

- `npm run prisma:validate` — зелёный; миграции применены (`migrate:deploy`), клиент
  сгенерирован.
- `npm run test:unit -w art-shop-backend -- src/modules/shops` — 5 файлов / 78 тестов зелёные.
- `npm run test:e2e -w art-shop-backend -- test/e2e/brand-application.e2e-spec.ts` — 8 тестов
  зелёные; `test/e2e/brand-approval.e2e-spec.ts` — 8 тестов зелёные.
- `npm run api:check` — зелёный: eslint, depcruise, tsc, unit, e2e/integration 46 файлов /
  316 тестов.
- `npm run web:check` — зелёный: eslint, tsc, vitest 69 файлов / 325 тестов.

## 6. Ограничения и риски

- Категории заявки хранятся как id без проверки существования: `shops` не может импортировать
  `catalog` (цикл `catalog → shops`), порт проверки категорий не заводился.
- Фото портфолио показываются превью только в текущей сессии мастера: после перезагрузки видны
  идентификаторы файлов (публичных URL по `mediaId` API заявки не отдаёт).
- Письма о решениях куратора (отказ, уточнения, лист ожидания) не отправляются — по плану это
  этап 3.2; сейчас решение видно в кабинете и по публичной ссылке.
- Ручной сценарий `DEMO.md` §8.11 автоматикой не заменяется — в браузере не прогонялся.
- Миграция переписывает `BrandApplication`; на dev-базе таблица была пуста, перенос строк
  проверен только SQL-разбором.

## 7. Следующий шаг

Этап 3.2 плана — очередь заявок, чек-лист, Brand 360.


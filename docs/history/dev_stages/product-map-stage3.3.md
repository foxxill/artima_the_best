# Программа продуктовой карты · цикл 3 · этап 3.3: онбординг, KYC-порт, договор, go-live

**Дата:** 2026-12-28.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.5.3.
**Статус:** закрыт — у бренда появился чек-лист запуска из девяти шагов с прогрессом и
блокерами, версионируемый договор продавца, KYC/KYB через порт с fake-заглушкой и
go-live review с гейтом `409 ONBOARDING_INCOMPLETE`.

## 1. Что сделано

### 1.1 Схема и миграция

- Миграция `onboarding_kyc_agreement`: `shops.AgreementDocument` (версии договора: `version`
  уникален, `isDraft`, `isActive`, `publishedAt`), `shops.SellerAgreement` (принятие:
  `@@unique([shopId, documentId])`, `acceptedByUserId` без FK, `documentId` — `RESTRICT`),
  `shops.VerificationCase` (одна на бренд, `VerificationStatus`, `provider`,
  `providerReference`, `documents` JSON), `OnboardingChecklist.goLiveRequestedAt`; CHECK
  непустых версии/названия/текста/провайдера и JSON-массива документов; сид версии `v1`
  договора продавца с пометкой «проект» (`D-03`).

### 1.2 Домен

- `shops/domain/onboarding-progress.ts`: `computeOnboardingSteps` (9 шагов из фактов бренда),
  `onboardingProgress`, `onboardingBlockers`, `assertCanGoLive` (`409 ONBOARDING_INCOMPLETE`
  с `details.missing` и `details.openSteps`), `stepsChanged`; обязательные шаги —
  `AGREEMENT` и `VERIFICATION`, минимум товаров — 3.
- `agreement.entity.ts` / `agreement.repository.ts`, `verification.entity.ts` /
  `verification.repository.ts`, порт `domain/ports/verification-provider.port.ts`
  (`VerificationProvider`, режимы `auto`/`manual`, действие `approve`/`decline`).
- `onboarding-checklist.entity.ts` += `goLiveRequestedAt`; репозиторий += `updateSteps`,
  `markGoLive`.

### 1.3 Инфраструктура и API

- `PrismaAgreementRepository`, `PrismaVerificationCaseRepository`,
  `FakeVerificationProvider` (`ST-03`: `auto` подтверждает сразу, `manual` ждёт решения;
  документы `IDENTITY`/`BUSINESS` не проверяются).
- `OnboardingService`: `GET /api/studio/onboarding`, `POST /api/studio/documents/:version/accept`,
  `POST /api/studio/verification/start`, `POST /api/studio/verification/refresh`,
  `POST /api/studio/go-live`; `StudioController` (`@Roles('SELLER')`).
- Конфиг: `VERIFICATION_PROVIDER=fake`, `VERIFICATION_FAKE_MODE=auto|manual`; в production с
  fake-верификацией приложение не стартует (`FAKE_VERIFICATION_FORBIDDEN_IN_PRODUCTION`).
- Ошибки: `ONBOARDING_INCOMPLETE`, `ONBOARDING_NOT_STARTED`, `AGREEMENT_VERSION_NOT_FOUND`,
  `VERIFICATION_NOT_STARTED`, `VERIFICATION_NOT_REQUIRED`.

### 1.4 Web

- `OnboardingPage` (`/seller/onboarding`, `STU-02`): прогресс-бар, девять шагов со ссылками
  на нужный раздел, блокеры, кнопка «Отправить на запуск» и дата отправки.
- `VerificationPage` (`/seller/verification`, `STU-03`): статус, документы, «Начать проверку»,
  «Обновить статус», помеченный тестовый режим заглушки и кнопки решения в `manual`.
- `DocumentsPage` (`/seller/documents`, `STU-33`): версии договора, пометка «проект», текст,
  принятие версии и дата принятия.
- `OnboardingSummary` на `/seller` (прогресс и переход к чек-листу), ссылки «Запуск» и
  «Документы» в `SellerNav`.
- Тесты: `OnboardingPage.test.tsx` (3), `VerificationPage.test.tsx` (3),
  `DocumentsPage.test.tsx` (2).

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261228060000_onboarding_kyc_agreement/migration.sql`;
- `apps/api/src/modules/shops/domain/onboarding-progress.ts` (+ `.spec.ts`),
  `agreement.entity.ts`, `agreement.repository.ts`, `verification.entity.ts`,
  `verification.repository.ts`, `ports/verification-provider.port.ts`;
- `apps/api/src/modules/shops/infrastructure/prisma-agreement.repository.ts`,
  `prisma-verification-case.repository.ts`, `fake-verification.provider.ts`;
- `apps/api/src/modules/shops/application/onboarding.service.ts`, `dto/onboarding.dto.ts`;
- `apps/api/src/modules/shops/presentation/studio.controller.ts`;
- `apps/api/test/e2e/studio-onboarding.e2e-spec.ts`,
  `apps/api/test/e2e/studio-verification-manual.e2e-spec.ts`;
- `apps/web/src/api/studio.ts`, `apps/web/src/features/seller/OnboardingPage.tsx` (+ `.test.tsx`),
  `VerificationPage.tsx` (+ `.test.tsx`), `DocumentsPage.tsx` (+ `.test.tsx`),
  `OnboardingSummary.tsx`;
- `docs/history/dev_stages/product-map-stage3.3.md` (этот отчёт).

Изменены: `prisma/schema/shops.prisma`, `shops.module.ts`, `onboarding-checklist.entity.ts`,
`onboarding-checklist.repository.ts`, `prisma-onboarding-checklist.repository.ts`,
`shared/kernel/config/index.ts` (+ `config.spec.ts`), `apps/api/.env.example`,
`test/env.ts` (`VERIFICATION_FAKE_MODE=auto` в тестах); web — `api/types.ts`, `app/App.tsx`,
`features/seller/queries.ts`, `SellerNav.tsx`, `SellerPage.tsx`,
`features/admin/Brand360Page.test.tsx`; документация — `docs/API.md`, `docs/DATA-MODEL.md`,
`docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`, `docs/DEMO.md`, `docs/TESTING.md`,
`docs/STATUS.md`, `docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`,
`apps/web/README.md`.

## 3. Решения

- Статусы шагов считаются из фактов бренда при каждом чтении и сохраняются в чек-лист:
  прогресс не расходится с данными, а Brand 360 показывает тот же снимок.
- Обязательные для go-live шаги — только `AGREEMENT` и `VERIFICATION` (правило этапа в
  плане); `PAYOUTS` (этап 9.3) и `TWO_FACTOR` (этап 3.5) остаются рекомендательными и ждут
  своих этапов, иначе go-live был бы недостижим.
- «Доставка настроена» = указан город и хотя бы один способ получения (платная доставка или
  адрес самовывоза); «Brand Space заполнен» = лого, обложка и история; «Политики заданы» =
  политика возврата и сроки изготовления; «Товары» = три опубликованных товара (через
  kernel-порт `BrandCatalogPort`).
- Договор версионируется: действующая версия — самая новая из активных; принятие хранится по
  `(shopId, documentId)`, поэтому публикация новой версии возвращает шаг `AGREEMENT`, а её
  принятие снимает требование. Текст `v1` — проект до юридического утверждения (`D-03`),
  публикация новых версий — миграцией до этапа 12.3.
- Заглушка KYC повторяет паттерн fake-оплаты: режим `auto`/`manual` в конфиге, в БД провайдер
  всегда `fake`, решение в `manual` приходит явным `action` в `refresh`, в UI — пометка
  «тестовый режим». В production с fake-верификацией приложение не стартует.
- Чек-лист для брендов, одобренных до этапа 3.2, создаётся при первом открытии онбординга
  (`createIfMissing`), чтобы старые активные бренды не получили `404`.

## 4. Заглушки

- `ST-03` (KYC/KYB) — реализована: `FakeVerificationProvider`, `provider = 'fake'`,
  `VERIFICATION_FAKE_MODE=auto|manual`, документы не проверяются. Условие замены — `D-09`
  (выбор провайдера): адаптер в `shops/infrastructure`, порт и домен не меняются.
- `D-03` (правовые тексты) — текст договора `v1` помечен «проект» (`isDraft`), заменяется
  утверждённым текстом на этапе 12.3.

## 5. Проверки

- `npm run prisma:validate` — зелёный; миграция `onboarding_kyc_agreement` применена
  (`migrate deploy`), клиент сгенерирован.
- `npm run test:unit -w art-shop-backend -- src/modules/shops` — 9 файлов / 98 тестов зелёные.
- `npm run test:e2e -w art-shop-backend -- test/e2e/studio-onboarding.e2e-spec.ts` — 8 тестов
  зелёные; `studio-verification-manual.e2e-spec.ts` — 4 теста зелёные.
- `npm run api:check` — зелёный: eslint, depcruise, tsc, unit 83 файла / 731 тест,
  e2e/integration 49 файлов / 335 тестов.
- `npm run web:check` — зелёный: eslint, tsc, vitest 75 файлов / 341 тест.

## 6. Ограничения и риски

- Реального KYC-провайдера нет (`ST-03`): документы не загружаются и не проверяются, статус
  меняется заглушкой; в production приложение с fake-верификацией не стартует.
- Публикация новых версий договора и админка документов — этап 12.3; сейчас версия заводится
  миграцией.
- Шаги `PAYOUTS` и `TWO_FACTOR` всегда `PENDING` до этапов 9.3 и 3.5.
- Go-live review не создаёт очередь для staff: заявка фиксируется отметкой
  `goLiveRequestedAt`, бренд уже `ACTIVE` после одобрения заявки (этап 3.2).
- Ручной сценарий `DEMO.md` §8.13 автоматикой не заменяется — в браузере не прогонялся.

## 7. Следующий шаг

Этап 3.4 плана — команда бренда и права.

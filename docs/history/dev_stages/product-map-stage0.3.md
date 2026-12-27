# Программа продуктовой карты · цикл 0 · этап 0.3: флаги, баннер, обслуживание

**Дата:** 2026-12-27.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.2.3.
**Статус:** закрыт — миграции применены, API unit + e2e и web-тесты зелёные.

## 1. Что сделано

- **Данные** (`platform.prisma`, миграции `20261227150000_platform_flags_banner_maintenance` и
  `20261227150100_platform_feature_flags_seed`): `FeatureFlag` (`key`, `enabled`, `scope`,
  `version`, `comment`), `SystemBanner` (одна запись `id = 'default'`, период, уровень),
  `MaintenanceWindow` (начало, конец, сообщение, индекс `(startsAt, endsAt)`). Сид флагов
  `web.home.promo` и `web.home.recommendations` — включены, чтобы витрина не изменилась.
- **Домен и применение** (`modules/platform`): `SystemStateRepository`
  (`listFlags`, `findFlag`, `updateFlag`, `findBanner`, `upsertBanner`, `deleteBanner`,
  `listUpcomingMaintenance`, `createMaintenance`, `deleteMaintenanceEndedBefore`),
  `SystemStateService` (`status`, `setFlag`, `setBanner`, `clearBanner`, `scheduleMaintenance`,
  `activeMaintenance`, `syncMaintenance`). Версия флага инкрементируется в репозитории.
- **API**: `GET /api/system/status` (публичный), `GET/PATCH /api/admin/system/flags`,
  `GET/PUT/DELETE /api/admin/system/banner`, `POST /api/admin/system/maintenance`; ошибки
  `FLAG_NOT_FOUND` (404), `VALIDATION_ERROR` (422). DTO — zod (`system.dto.ts`).
- **Режим обслуживания**: `MaintenanceInterceptor` регистрируется через `APP_INTERCEPTOR` в
  `PlatformModule`. Изменяющие запросы не-staff получают `503 MAINTENANCE_ACTIVE` с
  `details.{message,endsAt}` и `Retry-After`; чтение, `/health`, `/auth`, `/system` проходят.
  Проверка кэшируется на 5 с, админские изменения сбрасывают кэш.
- **Воркер**: `PlatformMaintenanceWorker` (`PLATFORM_WORKER_ENABLED`, тик 60 с) логирует
  переходы режима и удаляет окна, закончившиеся более 30 дней назад.
- **Web**: `api/system.ts`, `app/SystemFlagsProvider` (`useFlag` — неизвестный флаг считается
  включённым), `ui/SystemBanner` в шапке, `features/system/MaintenancePage` (`/maintenance`),
  реакция на `503` через событие `artima:maintenance` в `api/client.ts`; главная скрывает
  промо и рекомендации по флагам.


## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261227150000_platform_flags_banner_maintenance/migration.sql`,
  `20261227150100_platform_feature_flags_seed/migration.sql`;
- `apps/api/src/modules/platform/domain/system-state.{entity,repository}.ts`;
- `apps/api/src/modules/platform/infrastructure/prisma-system-state.repository.ts`;
- `apps/api/src/modules/platform/application/{system-state.service,platform-maintenance.worker}.ts`
  (+ `.spec.ts`), `application/dto/system.dto.ts`;
- `apps/api/src/modules/platform/presentation/{system.controller,admin-system.controller,maintenance.interceptor}.ts`
  (+ `maintenance.interceptor.spec.ts`);
- `apps/api/test/e2e/system-status.e2e-spec.ts`;
- `apps/web/src/api/system.ts`, `apps/web/src/app/SystemFlagsProvider.tsx` (+ test),
  `apps/web/src/ui/SystemBanner.tsx`, `apps/web/src/features/system/MaintenancePage.tsx`.

Изменены: `platform.prisma`, `platform.module.ts`, `platform/index.ts`,
`shared/kernel/config/index.ts`, `apps/api/.env.example`, `apps/api/test/env.ts`,
`.github/workflows/ci.yml`, `apps/web/src/api/{types,client}.ts`,
`apps/web/src/app/{App,AppLayout}.tsx`, `apps/web/src/features/home/HomePage.tsx`;
документация — `docs/API.md`, `docs/ARCHITECTURE.md` (§6, §6.1), `docs/DATA-MODEL.md`,
`apps/web/README.md`.

## 3. Решения

- **Обслуживание — интерсептор, а не guard.** Только после гардов известны роли, поэтому
  `401/403` остаются приоритетнее `503`, а staff может продолжать работу.
- **Окно вместо флага `maintenance = true`.** Состояние выводится из времени: «включение» и
  «выключение» не требуют записи и не могут залипнуть; воркер лишь логирует переходы и чистит
  историю.
- **Кэш 5 секунд на проверку обслуживания.** Проверка нужна на каждый изменяющий запрос, а
  окно измеряется минутами: цена задержки меньше, чем нагрузка на БД.
- **Неизвестный флаг = включён.** Скрывать блок из-за опечатки в ключе опаснее, чем показать
  лишний блок; отсутствие статуса (сеть, 500) тоже не ломает витрину.
- **Флаги создаёт миграция, админ меняет значения.** Ключи — часть контракта витрины, поэтому
  произвольное создание из UI отложено вместе с админкой настроек (`ADM-32`).
- **`/system/status` публичный.** Витрине он нужен до входа; конфиденциальных данных в нём нет.

## 4. Заглушки и открытые решения

- Админского UI для флагов/баннера/обслуживания пока нет: управление через API (кандидат в
  цикл 14, `ADM-13`/`ADM-32`).
- `PLATFORM_*` в [`DEPLOYMENT.md`](../../DEPLOYMENT.md) §3.1: `PLATFORM_WORKER_ENABLED` уже
  читается, `MAINTENANCE_AUTO_ENABLED` и `SYSTEM_BANNER_CACHE_SECONDS` остаются планом.
- Новых `ST-*` нет: флаги и обслуживание — рабочие механизмы; денег и права этап не касается.

## 5. Проверки

- API unit: `system-state.service.spec.ts` — 9 сценариев (статус, период баннера, окно,
  `404 FLAG_NOT_FOUND`, кэш, будущее окно, `422` на прошедшее окно, `syncMaintenance`);
  `maintenance.interceptor.spec.ts` — 4 (чтение, покупатель, staff и `/auth`, вне обслуживания);
  `platform-maintenance.worker.spec.ts` — 3;
- e2e `system-status.e2e-spec.ts` — 6 (публичный статус, роли флагов и `404/422`, баннер и
  снятие, `422` на невозможный период, `503` для покупателя при живом staff, `422` на прошедшее
  окно). Для проверки `503` тест ждёт истечения 5-секундного кэша;
- полный прогон: `npm run check -w art-shop-backend` — 471 unit и 231 e2e зелёные;
  `npm run web:check` — 217 тестов зелёные.

## 6. Следующий шаг

Этап 0.4 — транзакционные коммуникации: схема `notifications` (`NotificationTemplate`,
`NotificationOutbox`, `NotificationPreference`, `NotificationLog`), порт `MailSender` с
`FileMailSender` (`ST-01`), `NotificationOutboxWorker` (`NOTIFICATION_WORKER_ENABLED`),
`GET/PATCH /api/me/notifications/preferences` и e2e «регистрация → письмо в `.mail/*.eml`».

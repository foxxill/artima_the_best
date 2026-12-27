# Программа продуктовой карты · цикл 0 · этап 0.4: письма, outbox, шаблоны

**Дата:** 2026-12-27.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.2.4.
**ADR:** [`docs/decisions/0010-notifications-outbox-and-templates.md`](../../decisions/0010-notifications-outbox-and-templates.md).
**Статус:** закрыт — миграции применены, api unit + e2e и web-тесты зелёные.

## 1. Что сделано

- **Данные** (`notifications.prisma`, миграции `20261227160000_notification_outbox` и
  `20261227160100_notification_templates_seed`): enum `NotificationChannel`
  (`EMAIL`/`IN_APP`) и `NotificationOutboxStatus` (`PENDING`/`SENT`/`FAILED`);
  `NotificationTemplate` (`code`, `channel`, `version`, `subject`, `body`, `variables[]`,
  `isActive`, `@@unique(code, channel, version)`); `NotificationOutbox` (уникальный
  `idempotencyKey`, получатель, `data`, `status`, `attempts`, `runAfter`, `lastError`,
  `sentAt`, индекс `(status, runAfter)`); `NotificationLog` (провайдер, `messageId`, статус);
  `NotificationPreference` (`@@id(userId, type, channel)`). Сид шаблона `auth.welcome` v1 с
  переменными `displayName`, `link`, `webUrl`.
- **Домен**: `notification-event.entity.ts` (каналы, статусы, реестр транзакционных и
  маркетинговых типов, `resolveChannelPreferences` — транзакционные всегда включены),
  `notification-template.entity.ts` (`renderNotification`: подстановка только объявленных
  переменных), `notification-outbox.entity.ts` (`nextNotificationRunAfter`, аренда 10 минут),
  порты `MailSender` и `NotificationOutboxRepository`.
- **Kernel-порт**: `shared/kernel/notifications/notification-queue.port.ts` —
  `NotificationQueue`, `EnqueueNotificationInput`, `AUTH_WELCOME_EVENT`. Порт в kernel, а не в
  модуле: иначе `identity → notifications → catalog → shops → identity` даёт цикл.
- **Инфраструктура**: `PrismaNotificationOutboxRepository` (шаблоны, `enqueue` c
  `ON CONFLICT DO NOTHING`, захват `FOR UPDATE SKIP LOCKED`, ретраи, журнал),
  `FileMailSender` (`ST-01`: `.mail/*.eml`, RFC 2047 для кириллицы в теме), фабрика по
  `MAIL_TRANSPORT`; `PrismaNotificationRepository` получил канальные настройки.
- **Применение**: `NotificationQueueService` (маркетинг → `MARKETING_CONSENT_REQUIRED`,
  неизвестный тип → `VALIDATION_ERROR`), `NotificationOutboxWorker`
  (`NOTIFICATION_WORKER_ENABLED`, пачка, экспоненциальный повтор, `FAILED` + журнал),
  `NotificationService` — `GET/PATCH /api/me/notifications/preferences` с блоком `email` и
  списком `transactional`; попытка выключить транзакционный тип — `409
  TRANSACTIONAL_TYPE_LOCKED`.
- **Регистрация**: `RegisterUseCase` выполняет создание аккаунта и постановку `auth.welcome` в
  одной транзакции (`UnitOfWork`), `AccountRepository.createWithRole(input, tx?)` принимает
  внешнюю транзакцию; профиль по-прежнему создаётся после (`users`, идемпотентно).
- **Конфиг и окружение**: `MAIL_TRANSPORT`, `MAIL_FROM`, `MAIL_OUTBOX_DIR`,
  `NOTIFICATION_WORKER_ENABLED`, `NOTIFICATION_BATCH_SIZE`, `NOTIFICATION_MAX_ATTEMPTS`,
  `NOTIFICATION_RETRY_BASE_SECONDS`; `.env.example`, `test/env.ts` (`.mail-test`),
  `global-setup` (очистка outbox/журнала/настроек и каталога писем), CI, `.gitignore`.

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261227160000_notification_outbox/migration.sql`,
  `20261227160100_notification_templates_seed/migration.sql`;
- `apps/api/src/shared/kernel/notifications/notification-queue.port.ts`;
- `apps/api/src/modules/notifications/domain/notification-event.entity.ts` (+ spec),
  `notification-template.entity.ts` (+ spec), `notification-outbox.entity.ts`,
  `notification-outbox.repository.ts`, `ports/mail-sender.port.ts`;
- `apps/api/src/modules/notifications/infrastructure/prisma-notification-outbox.repository.ts`,
  `file-mail-sender.ts` (+ spec), `mail-sender.factory.ts`;
- `apps/api/src/modules/notifications/application/notification-queue.service.ts` (+ spec),
  `notification-outbox.worker.ts` (+ spec);
- `apps/api/test/e2e/notifications-outbox.e2e-spec.ts`.

Изменены: `apps/api/prisma/schema/notifications.prisma`, `notifications.module.ts`,
`notifications/index.ts`, `notifications/application/notification.service.ts` (+ spec),
`notifications/application/dto/notification.dto.ts`,
`notifications/presentation/me-notifications.controller.ts`,
`notifications/infrastructure/prisma-notification.repository.ts`,
`identity/application/register.use-case.ts` (+ spec), `identity/domain/account.repository.ts`,
`identity/infrastructure/prisma-account.repository.ts`, `shared/kernel/config/index.ts`,
`apps/api/.env.example`, `apps/api/test/env.ts`, `apps/api/test/global-setup.ts`,
`.github/workflows/ci.yml`, `.gitignore`; документация — `docs/API.md`,
`docs/ARCHITECTURE.md` (§3, §6, §6.2, §7), `docs/DATA-MODEL.md`, `docs/DEPLOYMENT.md`
(§3, §3.1), `docs/TESTING.md`, `docs/decisions/0010-*.md`.

## 3. Решения

- **Порт в kernel, модуль `@Global()`.** `notifications` читает `orders`, `catalog`,
  `community`, а `identity` и будущий `orders` — производители событий; прямой импорт модуля
  дал бы цикл (`dependency-cruiser: no-circular`). Код типа — строка, реестр проверяет
  реализация.
- **`NotificationSetting` и `NotificationPreference` не сливаются.** Первая — переключатели
  ленты (типы-источники), вторая — внешние каналы (коды матрицы §5.17). Наборы типов разные;
  унификация отложена до привязки событий в циклах 3–10.
- **Письмо в одной транзакции с аккаунтом.** `createWithRole` принимает `tx`; ошибка постановки
  в outbox откатывает регистрацию — «аккаунт без письма» и «письмо без аккаунта» невозможны.
- **Захват с арендой вместо `RUNNING`.** `attempts++` и `runAfter = now + 10 минут`: доставка
  «хотя бы один раз», падение процесса возвращает письмо в очередь, второй воркер не берёт ту
  же строку.
- **Ошибка шаблона — сразу `FAILED`.** Нет шаблона или данных — ретрай не поможет; молчаливых
  потерь нет: строка и `NotificationLog(FAILED)` остаются.
- **`webUrl` подставляет воркер.** Шаблон хранит относительный deep-link; смена домена витрины
  (`D-07`) не требует новой версии шаблона.
- **Маркетинг отклоняется явно.** `MARKETING_CONSENT_REQUIRED` и на постановку в outbox, и на
  включение настройки — до появления модели согласий (`D-03`) согласие не подразумевается.

## 4. Заглушки и открытые решения

- `ST-01` — `FileMailSender` (`.mail/*.eml`), заменяется SMTP/API-адаптером после `D-09`;
  переменные провайдера появятся новой строкой в [`DEPLOYMENT.md`](../../DEPLOYMENT.md) §3.1.
- `D-03` — согласия на маркетинг: типы объявлены, но постановка и включение отклоняются.
- `D-07` — домен витрины: шаблоны относительные, адрес подставляет воркер.
- Админки шаблонов нет: тексты меняются миграцией (кандидат в `ADM-32`).
- UI канальных настроек нет: маршрут готов, страница — цикл 13/14.
- Письма восстановления пароля (`AUTH-03`) и заказов подключаются тем же портом в своих
  циклах; в 0.4 их нет.

## 5. Проверки

- API unit: 505 тестов (было 471) — новые 48: рендер переменных (6), реестр типов и
  `resolveChannelPreferences` (7), файловый транспорт (3), очередь (5), воркер (7), настройки
  сервиса (+5 в существующем файле), регистрация (4→5, включая откат при ошибке outbox).
- e2e `notifications-outbox.e2e-spec.ts` — 10 сценариев: регистрация → строка outbox,
  идемпотентность (`queued: false`), отправка в `.mail` + журнал, повторный проход без дубля,
  `GET` настроек, `409 TRANSACTIONAL_TYPE_LOCKED`, `409 MARKETING_CONSENT_REQUIRED`, сохранение
  отказа от маркетинга, `422 VALIDATION_ERROR` на неизвестный код, маркетинг не ставится в
  outbox.
- Полный прогон: `npm run check -w art-shop-backend` — 505 unit и 241 e2e зелёные;
  `npm run web:check` — 217 тестов зелёные (web не менялся).
- Миграции: `prisma validate`, `prisma generate`, `migrate deploy` (dev и `art_shop_test`) —
  успешно.

## 6. Ограничения и риски

- Доставка «хотя бы один раз»: при падении процесса между отправкой и `markSent` письмо уйдёт
  повторно. Дубли исключает только `idempotencyKey` на постановке, не на отправке.
- `FileMailSender` не ограничивает размер письма и не валидирует содержимое: шаблоны под
  контролем миграций.
- `NotificationLog` не чистится автоматически — политика хранения из этапа 13.2.
- Настройки каналов влияют только на будущие события: транзакционные письма отправляются
  всегда, их переключатель намеренно заблокирован.

## 7. Следующий шаг

Этап 1.1 — таксономия: схема атрибутов (`AttributeDefinition`, `AttributeOption`,
`ProductAttribute`), миграция дерева категорий 5→6 и сид определений (`D-06` — до решения
категории остаются текущими).



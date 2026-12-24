# Демо v1 — этап 3 (Допуск брендов)

**Статус:** закрыт · **Дата:** 24.12.2026 · **Основа:** `docs/product/demo-v1-plan.md`, раздел
«Этап 3. Допуск брендов»; ADR `docs/decisions/0003-brand-approval-and-curation.md`.
Коммиты: 3a — `a139920` (API и данные), 3b — этот (web, скрипты, отчёт).

## Цель

Бренд не продаёт до одобрения: заявка на сайте → решение модератора в админке; новые
мастерские стартуют в `DRAFT`; витрина отдаёт только публичные поля; товары бренда
становятся видны после `APPROVE` и скрываются при `SUSPEND`.

## Что сделано — часть 3a (API, коммит `a139920`)

- **Схема и миграция `20261224102729_brand_approval`**: в `ShopStatus` добавлены
  `PENDING_REVIEW`, `CHANGES_REQUESTED`, `REJECTED`; `Shop.status @default(DRAFT)` и
  `returnPolicy`; модели `BrandApplication` (одна на магазин) и `ShopModerationEvent`
  (история решений с индексом `shopId+createdAt`). SQL: только `ALTER TYPE`, `ADD COLUMN`,
  `SET DEFAULT 'DRAFT'`, `CREATE TABLE`, индекс и FK — без `DROP` и без вставок с новыми
  значениями enum. Существующие `ACTIVE` не тронуты.
- **Домен `shop-moderation.ts`**: матрица переходов `nextShopStatus` (10 разрешённых пар,
  остальные — `412 INVALID_STATUS_TRANSITION`) и `assertModerationNotes`
  (`422 MODERATION_REASON_REQUIRED` для всех решений кроме `APPROVE`,
  `422 MODERATION_MESSAGE_REQUIRED` для `REQUEST_CHANGES`/`REJECT`/`SUSPEND`/`RECHECK`).
  `RECHECK` из `ACTIVE`/`SUSPENDED` реализован как в плане. Unit-спек: 16 тестов на все
  пары «статус × действие» и на пояснения.
- **Репозиторий и сервисы**: `getApplication`, `submitApplication`, `listByStatus`,
  `transition` (условный `updateMany` + событие и `reviewMessage` в одной транзакции),
  `listModerationEvents`. `ShopModerationService`: `submit` (заявка, `returnPolicy` и
  переход в `PENDING_REVIEW` одной транзакцией через `UnitOfWork`), `getMyApplication`
  (обёртка `{ status, application }`), `queue`, `getForReview`, `decide`
  (`403 OWN_SHOP_MODERATION`, сообщение отказа пишется в `BrandApplication.reviewMessage`).
- **HTTP**: `GET/POST /api/shops/me/application` (статические маршруты до `:slug`),
  `GET /api/admin/shops?status=`, `GET /api/admin/shops/:id`,
  `POST /api/admin/shops/:id/decision` (`ADMIN`/`MODERATOR`). DTO: `brand-application.dto.ts`
  (ИНН 10/12 цифр, портфолио до 10 ссылок, `rightsConfirmed: true`, `returnPolicy` 20–2000),
  `returnPolicy` также принимается в `PATCH /api/shops/me`.
- **Утечка закрыта**: `PublicShop`/`toPublicShop` применяется только в контроллере
  `GET /shops/:slug`; `ownerUserId`, `contactPhone`, `pickupAddress` в ответ не попадают.
  `ShopsService.getShopBySlug` по-прежнему отдаёт полный `Shop` внутренним модулям.
- **Публикация**: сообщение `SHOP_NOT_ACTIVE` — «Бренд ещё не прошёл проверку».
- **Тесты**: `brand-approval.e2e-spec.ts` (8 тестов: до одобрения витрина 404 и публикация
  412; подача заявки и `returnPolicy`; очередь и карточка только для команды; причина и
  сообщение; `reviewMessage` виден бренду; свой бренд — 403; `APPROVE` открывает каталог и
  поиск; `SUSPEND` убирает из витрины, каталога и поиска, `REINSTATE` возвращает;
  недопустимый переход 412). Хелпер `approveShop` переводит магазины в `ACTIVE` в
  фикстурах e2e (`auth-shop` теперь ждёт `DRAFT` и 404 витрины до одобрения).
  `docs/API.md`: коды `MODERATION_REASON_REQUIRED`, `MODERATION_MESSAGE_REQUIRED`.
  В `global-setup` добавлены новые таблицы в `TRUNCATE`.

## Что сделано — часть 3b (web, скрипты)

- **Web**: `ShopStatus` из 7 значений, `PublicShop`, `BrandApplication`, `BrandQueueItem`,
  `BrandReview`, `UpdateShopInput`; `getShop` возвращает `PublicShop`;
  `features/seller/labels.ts` с подписями всех статусов; `BrandApplicationForm`
  (react-hook-form + zod, ограничения зеркалят API, при повторной подаче поля заполняются
  прошлой заявкой); в `SellerPage` баннер по статусу с `reviewMessage` и форма при
  `DRAFT`/`CHANGES_REQUESTED`/`REJECTED`; `ShopSettingsForm` получил «Условия возврата»,
  витрина бренда показывает их, если заполнены; `BrandQueuePage` и `BrandReviewPage`
  (заявка, форма решения, история) на маршрутах `/admin/brands` и `/admin/brands/:id`
  под `RequireRole(['ADMIN', 'MODERATOR'])`; вкладка «Бренды» в `AdminLayout`.
- **Скрипты**: `smoke-stage1.mjs` проверяет `DRAFT` и 404 витрины до одобрения и одобряет
  магазин SQL; `smoke-stage2.mjs` одобряет бренд SQL перед публикацией; `seed-demo.mjs` —
  отказ при `NODE_ENV=production`, демо-сотрудники `demo.admin/moderator/editor` с ролями
  через `pg`, подача заявки и одобрение через админ-клиент (повторный запуск не переподаёт
  заявку и не трогает `ACTIVE`), заполнение `returnPolicy` у старых брендов. Чтобы двойной
  прогон не упирался в rate limit, `loginOrRegister` сначала пробует вход, а существование
  аккаунтов проверяется в БД (`ensureAccount`).

## Проверки

| Прогон | Результат |
|---|---|
| `api:check` — unit | 41 файл / 249 тестов |
| `api:check` — e2e + integration | 19 файлов / 133 теста |
| `web:check` — eslint, tsc, vitest | 22 файла / 66 тестов |
| `api:build`, `web:build` | код выхода 0 |
| `npm run seed:demo` дважды подряд | оба прогона — код 0, 6 мастерских и 58 товаров |

## Замечания

- **SUSPEND и каталог.** Фильтр каталога по бренду (`GET /api/products?shop=slug`) идёт
  через витрину, поэтому для приостановленного бренда возвращает 404; отсутствие товара
  проверяется по категории. Тест это фиксирует.
- **RECHECK.** Реализован по плану: `ACTIVE`/`SUSPENDED` → `PENDING_REVIEW`, то есть
  работающий бренд снимается с витрины до повторного одобрения. Если это нежелательно,
  правило меняется в одном месте (`TRANSITIONS` в `shop-moderation.ts`).
- **Rate limit в seed.** С дефолтами (`register` 20/час, `login` 20/мин) второй прогон
  исходной реализации получал `429 RATE_LIMITED`; после перехода на «вход → регистрация»
  и проверку аккаунта в БД двойной прогон проходит.
- **Старый процесс API.** На машине оставался процесс API на порту 3100 со старой сборкой;
  проверка seed шла на свежей сборке на порту 3200. Перед демо стоит перезапустить
  `npm run start`.
- **Документация.** Новые маршруты в `docs/API.md` не вносились (только коды по плану) —
  раздел обновляется в этапе 10.

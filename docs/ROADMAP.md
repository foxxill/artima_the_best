# Roadmap после MVP

## Уже сделано (кратко)

- аудит MVP и P0-исправления: TTL резервов из `PAYMENT_TTL_MINUTES`, `EXPIRED` для просроченных
  броней, сброс/очистка `IdempotencyRecord`, сохранение ошибки checkout, возврат зависших
  `RUNNING`-эмбеддингов в `PENDING`, «похожие» по сохранённому вектору;
- Gate 0/2: парольный вход (argon2id), СБП-заглушка, refresh-сессии с ротацией, CSRF
  double-submit, rate limit в памяти процесса;
- витрина artima: таксономия `Одежда и аксессуары / Дом и работа / Кастомизация / Повседневность / Коллекционное`,
  коллекции-теги `лимит`/`кастом`/`ручная работа`, сортировка по цене и keyset-курсор `v2`,
  демо-контент: 6 мастерских и 58 товаров;
- модульные границы: `media` владеет `MediaUsage`, `catalog` — жизненным циклом товара,
  `search` — self-contained read-model (этапы 11–12, см. `docs/history/dev_stages/stage11.md`,
  `stage12.md`); maintenance-воркеры по модулям;
- витрина: редизайн по направлению «Editorial Culture × Artistic Avant-garde» (ADR-0002) —
  главная `/` и каталог `/catalog`, новые плитки и быстрый «В корзину», демо-фото
  в `apps/web/public/design/` вместо `picsum.photos` (этап 14,
  см. `docs/history/dev_stages/stage14.md`);
- документация: `docs/API.md`, `docs/ARCHITECTURE.md`, `DATA-MODEL`, `DEPLOYMENT`, `TESTING`,
  `TROUBLESHOOTING`, `SECURITY`, `DEMO`, `docs/history/`;
- **«Демо v1» (этапы 0–10 плана `docs/product/demo-v1-plan.md`):** роли команды
  `ADMIN`/`MODERATOR`/`EDITOR`, заявки брендов и решения модератора, скрытие товаров,
  ручные подборки `ARTIMA SELECTS`, избранное и подписки, отзывы после получения заказа
  (скрытие модератором), админка `/admin`, витрина на 6 брендах и 58 товарах, runbook
  приёмки `docs/DEMO.md`, отчёты `docs/history/dev_stages/demo-v1-stage*.md`.
  Этап 10 закрыт по документации и автоматическим проверкам; ручной браузерный прогон
  (375 px, клавиатура) — чек-лист `docs/DEMO.md` §4.8.

## Текущий цикл — «Кабинеты v1» (в работе)

План, решения владельца и статусы этапов — [`docs/product/cabinets-v1-plan.md`](product/cabinets-v1-plan.md).
Объём: кабинет покупателя (каркас `/account`, адреса доставки, персональные подборки, лента
уведомлений и настройки) и инструменты бренда (аналитика магазина, массовые операции и
копирование товара, планирование публикаций, ответы на отзывы) — этапы 0–8.
Архитектурные решения — ADR-0004 (портовая композиция уведомлений и аналитики) и ADR-0005
(адресная книга и персональные подборки).

Не входит в цикл и остаётся здесь: реальный платёж и вебхуки, возвраты (`REFUNDED`) и выплаты,
скидки и промокоды, индивидуальные заказы, Q&A, персонализация товаров, письма и push.

## Программа реализации продуктовой карты (после «Кабинетов v1»)

План, циклы, этапы, открытые решения и реестр заглушек — [`product/product-map-plan-v1.md`](product/product-map-plan-v1.md).
Объём: циклы 0–15 — основания, таксономия, листинг и модерация, бренд, витрина, ARTIMA AI,
корзина и checkout с реальным платежом, исполнение, возвраты и споры, финансы, Trust & Safety,
контент, поддержка, аккаунт и данные, админ-платформа, приёмка пилота.
Продуктовые и юридические вопросы (`R-01…R-23` карты) остаются открытыми и помечены в плане как
`D-01…D-20`; до решения действуют дефолты из карты и заглушки из реестра плана.

Цикл 0 «Основания»: этапы 0.1 (ADR-0006/0007/0008/0010/0011), 0.2 (ADR-0009 с таблицей
`D-01…D-20` в статусе «не решено» и карта будущих переменных в [`DEPLOYMENT.md`](DEPLOYMENT.md)
§3.1), 0.3 (флаги, системный баннер, `GET /api/system/status`, режим обслуживания с
`503 MAINTENANCE_ACTIVE`, страница `/maintenance`), 0.4 (транзакционные письма: outbox,
шаблоны, `FileMailSender` как `ST-01`, воркер `NotificationOutboxWorker`, настройки каналов)
и 1.1 (словарь характеристик: `AttributeDefinition`/`AttributeOption`/`ProductAttribute`,
`seed:taxonomy`, бэкфилл демо-товаров), 1.2 (`GET /api/taxonomy`, админ-CRUD словаря,
`attributes` в seller API с проверкой обязательных при публикации, витринные поля категорий)
и 1.3 (фильтры `attr[...]` в листинге по живому словарю, `SearchCategory.isActive/position`,
скрытые ветки убраны из листинга, поиска и рекомендаций), 1.4 (web: админка словаря
`/admin/taxonomy`, шаг характеристик в редакторе товара, блок `PDP-09` на карточке,
витринные поля категорий, `attributes[]` в публичной карточке) и 2.1 (режимы наличия
`IN_STOCK|MADE_TO_ORDER|PREORDER|ONE_OF_A_KIND|LIMITED_EDITION` с CHECK, сроки/тираж,
`availability` в карточке и бейдж в листинге) закрыты; следующий — 2.2 (автопроверки и
полнота карточки). Дерево категорий уже шестикорневое, но `D-06` формально открыт
и на код не влияет.

## Предыдущий цикл — «Демо v2» (закрыт)

План, решения владельца и статусы этапов — [`docs/product/demo-v2-plan.md`](product/demo-v2-plan.md).
Цикл закрыт по коду и автоматике: единый UI-фундамент (тосты, типографика, формы,
изображения), галерея и категория товара в кабинете бренда, удаление медиа, разделы админки
«Отзывы», «Категории», «Покупатели», «Заказы» (чтение), security headers API и CSP/HSTS на
прокси, канон оплаты `manual` + `sbp`. Ручная приёмка по `docs/DEMO.md` §4.8–§4.11
остаётся за владельцем.

Ниже — что осталось; закрытые пункты Gate 0 оставлены как контекст отклонений.

## Gate 0 — Demo v2 (закрыт)

- `POST /api/auth/register` и `POST /api/auth/login`; `dev-login`, `AUTH_MODE` и
  `DEV_AUTH_FORBIDDEN_IN_PRODUCTION` удалены.
- `identity.Account.passwordHash`, argon2id через порт `PasswordHasher` /
  `Argon2PasswordHasher` (`@node-rs/argon2`), хеш-пустышка для неизвестного email.
- JWT-переменные переименованы в `JWT_ACCESS_SECRET` / `JWT_ACCESS_TTL`; старые
  `AUTH_DEV_JWT_SECRET` / `AUTH_ACCESS_TTL` читаются как временный fallback.
- СБП — UI-режим `PAYMENT_FAKE_UI=sbp|dev` поверх `FakePaymentProvider`:
  `PAYMENT_PROVIDER=fake` и `payments.*.provider='fake'` не меняются (иначе отчёты
  с фильтром `provider <> 'fake'` начнут считать демо-деньги).
- **Отклонения Gate 0 (закрыты в Gate 2):** один access-JWT жил 7 дней, не было
  refresh/CSRF/rate-limit. Сейчас access — 15 минут, refresh — 30 дней с ротацией,
  CSRF и rate limit включены.

## Gate 2 — сессии, CSRF, rate limit (закрыт частично, 2026-12)

- `POST /api/auth/refresh`: серверные сессии `identity.Session` (sha256-хеш refresh-токена),
  ротация на каждый refresh, повтор старого токена отзывает всё семейство; `logout` отзывает
  сессию; access-JWT живёт 15 минут (`JWT_ACCESS_TTL`), refresh — 30 дней (`JWT_REFRESH_TTL`).
- CSRF — double-submit: cookie `csrf_token` + заголовок `x-csrf-token` для изменяющих
  запросов с cookie входа (`403 CSRF_TOKEN_INVALID`).
- Rate limit в памяти процесса (`RATE_LIMIT_*`): login (ip+email), register (ip/час), media,
  search, общий лимит; ответ `429 RATE_LIMITED` + `Retry-After`.
- **Осталось из Gate 2:** сброс пароля, подтверждение email; распределённый rate limit
  (Redis/edge) при нескольких инстансах.

## P0 — до любого публичного запуска

1. Остаток Gate 2: сброс пароля и подтверждение email; распределённый rate limit.
2. Реальный платёж: `YooKassaDealProvider`, вебхуки, сверка, `PaymentStatus.REFUNDED`.
3. Убрать production-запреты только после 1–2; добавить security-review.
4. Полная компенсация частичного checkout при сбое платёжного провайдера.
5. Распределённый rate limit для всех публичных маршрутов; security headers API и CSP/HSTS
   на прокси уже сделаны (этап 7 «Демо v2»).

## P1 — удобство мастера и данные

1. ✅ Редактирование галереи после создания товара (`imageMediaIds`), stage 11.
2. ✅ Снятие с публикации / архив / скрытие (`ARCHIVED`, `isHidden`), stage 11; действия
   доступны и в кабинете автора.
3. ✅ Удаление медиа и очистка PENDING/READY-сирот; `DELETE /api/media/:id`, stage 11.
4. ✅ `card`/`thumb` URL в листинге вместо `full`, stage 11.
5. ✅ Maintenance-воркеры по модулям: `UserInteraction` TTL, старые `EmbeddingJob`, `Checkout`,
   `MediaUsage`, stage 11.
6. Единый `smoke-mvp.mjs` для сквозного сценария — следующий шаг.

## P2 — качество и масштаб

1. OpenAPI-спека из zod/контроллеров и генерация типов фронта.
2. CI: Postgres pgvector service, lint/typecheck/unit/e2e/web build, `prisma validate`.
3. Структурированные логи pino + `requestId`/`userId`/`durationMs`.
4. Outbox + BullMQ при появлении нескольких процессов/воркеров.
5. HNSW/`halfvec` после 5–10k товаров; гибрид RRF.
6. Отзывы и скрытие сделаны в «Демо v1» (этап 9); дальше — админ-раздел отзывов,
   жалобы/апелляции, агрегаты рейтинга в проекциях (`RatingAggregate`), уведомления.
   Отдельная админка команды/брендов/товаров/подборок уже есть (`/admin`).
7. `payout`/выплаты, возвраты, трек-номера перевозчиков.
8. ✅ `search` self-contained: `ProductSearchDoc`/`SearchCategory`/`UserProductSignal`,
   `SearchProjection.apply`, `search:rebuild` — stage 12.
9. **12B:** убрать общий `tx` из `catalog.reserve/commit/release/restock`; идемпотентные
   резервы и компенсация checkout после сбоя.

## Условия возврата отложенного

| Отложено | Когда возвращать |
|---|---|
| `core/embeddings`, `core/vector-store`, Qdrant | второй потребитель или >100k товаров |
| Outbox/BullMQ | несколько инстансов/воркеров, нужна доставка событий |
| Отдельный модуль рекомендаций | нужен отдельный деплой/БД или проекции |
| HNSW | замеры latency/recall на реальном каталоге |
| Реальные платежи | до любого публичного запуска |
# Roadmap после MVP

## Уже сделано (кратко)

- аудит MVP и P0-исправления: TTL резервов из `PAYMENT_TTL_MINUTES`, `EXPIRED` для просроченных
  броней, сброс/очистка `IdempotencyRecord`, сохранение ошибки checkout, возврат зависших
  `RUNNING`-эмбеддингов в `PENDING`, «похожие» по сохранённому вектору;
- Gate 0: парольный вход (argon2id), СБП-заглушка, refresh/CSRF/rate-limit отложены;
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
  `TROUBLESHOOTING`, `SECURITY`, `DEMO`, `docs/history/`.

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
- **Отклонения Gate 0:** нет refresh/CSRF/rate-limit; один access-JWT живёт 7 дней,
  выход только очищает cookie. Закрыть в Gate 2.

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
5. Rate limit и security headers для всех публичных маршрутов.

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
6. Отзывы, рейтинг, админка, уведомления — по baseline 3.0.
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
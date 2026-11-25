# Roadmap после MVP

## Уже сделано в этом аудите

- TTL резервов берётся из `PAYMENT_TTL_MINUTES`;
- просроченные `StockReservation` освобождаются и получают `EXPIRED`;
- просроченные/зависшие `IdempotencyRecord` сбрасываются и чистятся;
- ошибка после создания заказов сохраняется в `IdempotencyRecord`, повтор не создаёт
  второй checkout;
- `RUNNING` embedding-задачи старше 10 минут возвращаются в `PENDING` при старте;
- «похожие» используют модель сохранённого вектора, а не текущий AI-конфиг;
- добавлены Docker Compose, API/DEPLOYMENT/TESTING/TROUBLESHOOTING/SECURITY/DATA-MODEL
  документы и unit-тесты idempotency;
- в кабинете мастера появилось редактирование товара и настроек мастерской.

## P0 — до любого публичного запуска

1. Реальный вход: `passwordHash`, argon2, refresh-сессии, CSRF, throttling.
2. Реальный платёж: `YooKassaDealProvider`, вебхуки, сверка, `PaymentStatus.REFUNDED`.
3. Убрать production-запреты только после 1–2; добавить security-review.
4. Полная компенсация частичного checkout при сбое платёжного провайдера.
5. Rate limit и security headers для всех публичных маршрутов.

## P1 — удобство мастера и данные

1. Редактирование галереи после создания товара (API уже принимает `imageMediaIds`).
2. Снятие с публикации / архив / скрытие (`ARCHIVED`, `isHidden`).
3. Удаление медиа и очистка PENDING/READY-сирот; `DELETE /api/media/:id`.
4. `card`/`thumb` URL в листинге вместо `full`.
5. Maintenance-воркер: `UserInteraction` TTL, старые `EmbeddingJob`, `Checkout`.
6. Единый `smoke-mvp.mjs` для сквозного сценария.

## P2 — качество и масштаб

1. OpenAPI-спека из zod/контроллеров и генерация типов фронта.
2. CI: Postgres pgvector service, lint/typecheck/unit/e2e/web build, `prisma validate`.
3. Структурированные логи pino + `requestId`/`userId`/`durationMs`.
4. Outbox + BullMQ при появлении нескольких процессов/воркеров.
5. HNSW/`halfvec` после 5–10k товаров; гибрид RRF.
6. Отзывы, рейтинг, админка, уведомления — по baseline 3.0.
7. `payout`/выплаты, возвраты, трек-номера перевозчиков.

## Условия возврата отложенного

| Отложено | Когда возвращать |
|---|---|
| `core/embeddings`, `core/vector-store`, Qdrant | второй потребитель или >100k товаров |
| Outbox/BullMQ | несколько инстансов/воркеров, нужна доставка событий |
| Отдельный модуль рекомендаций | нужен отдельный деплой/БД или проекции |
| HNSW | замеры latency/recall на реальном каталоге |
| Реальные платежи | до любого публичного запуска |
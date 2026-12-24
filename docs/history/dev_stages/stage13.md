# Этап 13 — окно оплаты 15 минут, локальное медиа, Gate 2: сессии/CSRF/rate limit

**Статус:** закрыт · **Дата:** 24.12.2026 · **Основа:** `docs/ROADMAP.md` (Gate 2, P0/P1),
`docs/SECURITY.md`, `docs/API.md`; задача — пункты 2, 5 и 6 из обзора возможностей API

## Цель

1. Закрепить правило «корзина не бронирует»: бронь появляется только на checkout, окно
   оплаты и резерв — 15 минут; товар, купленный или зарезервированный другим, становится
   недоступным в корзине.
2. Убрать зависимость загрузки фото от MinIO/S3 в разработке и на демо — локальное
   хранилище за тем же портом `ObjectStorage`.
3. Закрыть основную часть Gate 2: refresh-сессии с ротацией, CSRF и rate limit; фронтенд
   обновляет сессию сам.

## Что сделано

### 1. Бронь только на оформлении (пункт 6)

- `PAYMENT_TTL_MINUTES` по умолчанию 30 → **15**; `RESERVATION_TTL_MS` (fallback) приведён
  к 15 минутам. Логика не менялась: `OrderExpiryWorker` и `checkout` уже читали значение из
  конфига. Миграций нет.
- Подтверждено поведение: позиция в корзине остаток не занимает; если товар купили или
  зарезервировали другие, `GET /api/cart` отдаёт `isAvailable: false`, `hasUnavailable: true`,
  `availableQty: 0`, checkout отвечает `409 CART_ITEM_UNAVAILABLE`, повторное добавление —
  `409 OUT_OF_STOCK`. После истечения чужого окна оплаты резерв снимается и позиция снова
  доступна.
- Новая e2e-спека `test/e2e/cart-availability.e2e-spec.ts` (4 теста, ручной режим оплаты):
  «корзина не занимает остаток», «купили, пока лежало в корзине», «пока B в окне оплаты —
  недоступно; после 15 минут — снова доступно и checkout проходит», проверка TTL из конфига.
- UI не менялся: `CartPage`/`CheckoutPage` уже показывают плашку и блокируют оформление.

### 2. Медиа без S3: локальное хранилище (пункт 5)

- `shared/storage/local-disk-object-storage.ts` — адаптер `ObjectStorage` на локальном диске:
  атомарная запись (tmp + rename), проверка ключа (без `..` и абсолютных путей), подпись
  ссылки загрузки HMAC-SHA256 (`key\ncontentType\nexpiresAt`), раздача производных.
- Маршруты `media/presentation/media-files.controller.ts`:
  - `PUT /api/media/local-upload` — без `AuthGuard` (авторизация = подпись + срок +
    `content-type`), сырое тело с лимитом `MEDIA_MAX_BYTES`, `413 MEDIA_TOO_LARGE`,
    `403 MEDIA_UPLOAD_INVALID` (битая/просроченная ссылка, чужой тип);
  - `GET /api/media/files/*` — публично, `image/webp`, `Cache-Control: immutable`, `nosniff`.
- Конфиг: `MEDIA_STORAGE=auto|s3|local` (`auto`: S3, если задан полный набор `S3_*` и
  `MEDIA_PUBLIC_BASE_URL`, иначе локальный диск), `MEDIA_LOCAL_DIR` (`.media`),
  `MEDIA_LOCAL_SECRET` (fallback `JWT_ACCESS_SECRET`). Выбор адаптера —
  `media-storage.factory.ts`; `isMediaConfigured` считается по выбранному режиму;
  `MediaService.requireBucket()` возвращает `local` в локальном режиме.
- Контракт API не изменился: шаги intent → `PUT` → complete те же, меняются только URL.
  В режиме S3 новые маршруты отвечают `403 MEDIA_UPLOAD_INVALID` / `404 MEDIA_NOT_FOUND`.
- `.gitignore` — `.media/`.
- Тесты: юнит `local-disk-object-storage.spec.ts` (5: подпись, срок, чужой тип, лимит,
  path traversal, удаление); e2e `media-local.e2e-spec.ts` (4: полный путь загрузки и
  раздачи, битая ссылка/тип, превышение лимита, 404). Существующий `media.e2e-spec.ts`
  на `InMemoryObjectStorage` не менялся.

### 3. Gate 2: refresh-сессии, CSRF, rate limit (пункт 2)

- Миграция `20261224025506_identity_sessions` (`--create-only`, SQL проверен): таблица
  `identity.Session` — `familyId`, `refreshTokenHash` (unique), `expiresAt`, `revokedAt`,
  `replacedBySessionId`, `userAgent`, `ip`.
- Refresh: непрозрачный токен 32 байта, в БД только sha256. `POST /api/auth/refresh` ротирует
  пару в том же семействе; повтор уже отозванного токена отзывает всё семейство и даёт
  `401 INVALID_TOKEN`; просроченный/неизвестный токен чистит cookie. `logout` отзывает сессию.
  `register`/`login` создают сессию. Cookie: `access_token` (15 минут), `refresh_token`
  (`httpOnly`, `path=/api/auth`, 30 дней), `csrf_token` (читает JS, 30 дней).
- CSRF: глобальный `CsrfGuard` — double-submit (`csrf_token` + `x-csrf-token`) для всех
  изменяющих запросов с cookie входа; гостю `csrf_token` выдаёт `csrf-cookie.middleware.ts`
  на `GET`; иначе `403 CSRF_TOKEN_INVALID`. Гость без cookie входа получает `401`, как раньше.
- Rate limit: глобальный `RateLimitGuard`, fixed-window в памяти процесса (`RATE_LIMIT_*`):
  вход по `ip+email`, регистрация — на IP за час, медиа, поиск, общий лимит на IP. Ответ
  `429 RATE_LIMITED` + `Retry-After` (у `DomainError` появились доп. заголовки).
- Веб-клиент `apps/web/src/api/client.ts`: подставляет `x-csrf-token` из cookie; на
  `401 INVALID_TOKEN` один раз (single-flight) вызывает `/auth/refresh` и повторяет запрос.
- Конфиг: `JWT_ACCESS_TTL` по умолчанию `15m`, `JWT_REFRESH_TTL` по умолчанию `30d`,
  `JWT_REFRESH_SECRET` удалён (непрозрачному токену секрет не нужен).
- Тесты: e2e `auth-sessions` (5), `csrf` (6), `rate-limit` (3); web `client.csrf.test.ts` (3);
  тестовый хелпер `test/support/auth.ts` запоминает CSRF-токен и подставляет его в изменяющие
  запросы агента (для спек, которые сами ходят в `/api/auth/*`, — `enableCsrf(agent, response)`).
  В `global-setup` добавлена очистка `identity.Session`.

## Проверки

- `npm run api:check` — **exit 0**: eslint, depcruise, tsc (оба tsconfig), 40 unit-файлов
  (в т.ч. `config.spec.ts` — 17, `local-disk-object-storage.spec.ts` — 5), 17 e2e/интеграционных
  файлов (104 существующих + новые `cart-availability`, `media-local`, `auth-sessions`, `csrf`,
  `rate-limit` — все зелёные);
- `npm run web:check` — **exit 0**: eslint, tsc, 15 тест-файлов;
- `prisma validate` — зелёный; миграция применена на dev-БД и на `art_shop_test`
  (`global-setup`).

Обновлены `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `docs/ROADMAP.md`,
`docs/DEMO.md`, `docs/DEPLOYMENT.md`, `docs/TROUBLESHOOTING.md`, `apps/api/.env.example`.

## Что сделать при выкатке

```powershell
npm run migrate:deploy
```

В `apps/api/.env` привести к новым значениям: `JWT_ACCESS_TTL=15m`, `JWT_REFRESH_TTL=30d`,
`PAYMENT_TTL_MINUTES=15`, при необходимости — `MEDIA_STORAGE`, `MEDIA_LOCAL_DIR`,
`RATE_LIMIT_*`. После смены `JWT_ACCESS_TTL` пользователи один раз переавторизуются
(старый access-JWT доживёт свой срок).

## Ограничения и следующий шаг

- Rate limit — на инстанс процесса (N инстансов = N× лимит); распределённый лимит
  (Redis/edge) остаётся в `ROADMAP.md`.
- Локальное медиа — только один инстанс и разработка/демо; в проде `MEDIA_STORAGE=s3`.
- Остаток Gate 2: сброс пароля и подтверждение email.
- Долг 12B (`orders` передаёт свой `tx` в `catalog.reserve/commit/...`) не трогался.
- `GET /api/media/files/*` не учитывается в лимите медиа (иначе страница с галереей
  упёрлась бы в него); считается только общим лимитом на IP.


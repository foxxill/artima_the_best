# Gate 0 — Demo v2: парольный вход и СБП-заглушка

**Статус:** закрыт · **Дата:** 26.11.2026 · **Основа:** `ARCHITECTURE-0.0.md`, Gate 0

## Цель

Убрать демо-вход по email без пароля и показать на демо оплату через СБП, не заводя
второй платёжный провайдер. Пароли — настоящие (argon2id), но без refresh/CSRF/rate-limit:
это осознанно отложено до Gate 2.

## Что сделано

### 1. Парольный вход

- Миграция `20261126120000_identity_password`: `identity."Account"."passwordHash" TEXT`.
- Порт `PasswordHasher` + адаптер `Argon2PasswordHasher` (`@node-rs/argon2`, argon2id,
  19 MiB / 2 прохода / 1 поток).
- `RegisterUseCase`: нормализация email, проверка занятости, хеширование, аккаунт `BUYER`
  + профиль, выпуск токена. Занятый email — `409 EMAIL_TAKEN` (включая гонку через unique-индекс).
- `LoginUseCase`: `findCredentialsByEmail`, проверка хеша, `touchLastLogin`, профиль,
  токен. Неизвестный email проверяется по хешу-пустышке; неверная пара — `401 INVALID_CREDENTIALS`;
  `BLOCKED` — `403 ACCOUNT_BLOCKED`.
- `POST /api/auth/register` (`201`) и `POST /api/auth/login` (`200`) возвращают
  `{ user, profile }` и ставят `access_token`.
- `dev-login`, `DevLoginUseCase`, `AUTH_MODE`, `DEV_AUTH_FORBIDDEN_IN_PRODUCTION` удалены.

### 2. JWT-конфиг

- `JWT_ACCESS_SECRET` / `JWT_ACCESS_TTL` — новые имена; старые `AUTH_DEV_JWT_SECRET` /
  `AUTH_ACCESS_TTL` читаются как fallback и будут удалены после перехода окружений.
- `JWT_REFRESH_SECRET` / `JWT_REFRESH_TTL` зарезервированы (опциональны, пока не используются).
- Форма JWT, `AuthGuard`, `RolesGuard`, cookie-контракт не менялись.

### 3. СБП как UI-режим

- `PAYMENT_FAKE_UI=sbp|dev` (по умолчанию `dev`).
- `FakePaymentProvider.confirmationUrl` ведёт на `/pay/sbp/:orderId` или `/dev/pay/:orderId`.
- `PAYMENT_PROVIDER=fake` и `payments.*.provider='fake'` не менялись: СБП не новый провайдер,
  а экран подтверждения той же заглушки. Это сохраняет отчёты с фильтром `provider <> 'fake'`.
- Web: `SbpPayPage` — сумма, тестовая плашка, демо-QR, кнопки «Я оплатил через СБП» /
  «Отменить оплату». Checkout редиректит на `confirmationUrl`, `OrderPage` ведёт на SBP-экран.

### 4. Web

- `LoginPage` — email + пароль; `RegisterPage` + маршрут `/register`.
- `api/auth.ts`: `login`, `register`, тип `AuthResponse`; `useLogin`/`useRegister`.
- Маршрут `/pay/sbp/:id` (защищён `RequireAuth`), отладочный `/dev/pay/:id` сохранён.

### 5. Тесты и seed

- Unit: `Argon2PasswordHasher`, `RegisterUseCase`, `LoginUseCase`; обновлён `config.spec`.
- E2E helper `test/support/auth.ts` (`registerUser`/`loginUser`, `TEST_PASSWORD`).
- Обновлены `auth-shop`, `cart`, `catalog`, `media`, `orders`, `orders-manual`,
  `recommendations`, `embeddings.integration`; `test/env.ts` принудительно ставит
  `PAYMENT_PROVIDER=fake`, `PAYMENT_FAKE_MODE=auto`, `PAYMENT_FAKE_UI=dev`.
- `seed-demo.mjs`: регистрация/вход с `DEMO_PASSWORD`, добавлен `demo.buyer@example.com`.
- Smoke-скрипты используют `/auth/register`.

## Переменные окружения

```dotenv
JWT_ACCESS_SECRET=<32+ символов>
JWT_ACCESS_TTL=7d
PAYMENT_PROVIDER=fake
PAYMENT_FAKE_MODE=manual   # для демо
PAYMENT_FAKE_UI=sbp        # для демо; dev — отладочная страница
DEMO_PASSWORD=demo-password-123
```

`AUTH_DEV_JWT_SECRET`/`AUTH_ACCESS_TTL` — только fallback. `AUTH_MODE` больше не читается.

## Проверка

- `npm run lint -w art-shop-backend` / `-w art-shop-web` — зелёные;
- `npm run typecheck -w art-shop-backend` / `-w art-shop-web` — зелёные;
- `npm run test:unit -w art-shop-backend` — 34 файла, 183 теста;
- `npm run test:e2e -w art-shop-backend` — 12 файлов, 92 теста (миграция применяется);
- `npm run test -w art-shop-web` — 9 файлов, 24 теста.

## Осознанные отклонения Gate 0

| Отклонение | Риск | Когда закрыть |
|---|---|---|
| Нет refresh-токенов и отзыва сессий | украденный access-JWT живёт до 7 дней | Gate 2 |
| Нет CSRF-токена | `SameSite=Lax` защищает не все сценарии | Gate 2 |
| Нет rate limit на login/register | brute force | Gate 2 |
| Нет сброса пароля/подтверждения email | забытый пароль = пересоздание аккаунта | Gate 2 |
| СБП — только UI, не реальный провайдер | деньги не двигаются | Gate 3+ (ЮKassa/СБП, вебхуки, сверка) |

## Что осталось на будущее

- Refresh-сессии с семьями и отзывом, CSRF, throttler, security headers.
- Сброс пароля и подтверждение email.
- Реальный платёжный провайдер, вебхуки, сверка, возвраты.
- Удаление legacy-переменных `AUTH_DEV_JWT_SECRET` / `AUTH_ACCESS_TTL` после перехода окружений.

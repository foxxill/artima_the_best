# Программа продуктовой карты · цикл 3 · этап 3.5: 2FA и требования для брендов и staff

**Дата:** 2026-12-28.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.5.5.
**Статус:** закрыт — у аккаунта появилась двухфакторная проверка TOTP с резервными кодами и
входом вторым шагом; роли из `MFA_ENFORCED_ROLES` без 2FA получают `403 MFA_REQUIRED` на
критичных маршрутах (`/api/admin/*`).

## 1. Что сделано

### 1.1 Схема и миграция

- Миграция `mfa_totp`: enum `identity.MfaEventType` (`MFA_ENABLED|MFA_DISABLED|MFA_FAILED`),
  поля `identity.Account.totpSecretEnc/totpEnabledAt/mfaRequiredAt`, таблицы
  `identity.RecoveryCode` (`codeHash`, `usedAt`, `@@unique([accountId, codeHash])`, индекс
  по `accountId`) и `identity.MfaEvent` (индекс `(accountId, createdAt)`); CHECK
  `Account_mfa_secret_chk` (включённая 2FA без секрета невозможна) и `RecoveryCode_codeHash_chk`
  (64 hex-символа). Строка `DROP INDEX` дрейфа `catalog.Product_reviewState_submittedAt_idx`
  из автоматически сгенерированной миграции убрана (как в этапе 3.4).

### 1.2 Домен

- `identity/domain/totp.ts`: TOTP по RFC 6238 на `node:crypto` (HMAC-SHA1, шаг 30 секунд,
  6 цифр, окно ±1 шаг, заглушка `ST-15`), base32, `generateTotpSecret()` (160 бит),
  `verifyTotp()`, `buildOtpAuthUri()` (`otpauth://totp/ARTIMA:<email>?secret=…&issuer=ARTIMA`).
- `identity/domain/recovery-code.ts`: 10 резервных кодов `XXXXX-XXXXX` (50 бит), нормализация
  без учёта регистра и разделителей, sha256-хеш для БД.
- `identity/domain/mfa-policy.ts`: `isMfaEnforced(roles, enforced)` (роли `MFA_ENFORCED_ROLES`),
  `MFA_CHALLENGE_PURPOSE = 'mfa_challenge'`, `MFA_CHALLENGE_TTL = '5m'`, типы событий.
- Порты: `MfaSecretCipher` (шифрование TOTP-секрета) и `MfaChallengeTokens` (одноразовый
  токен подтверждения входа).
- `Account` получил `mfaEnabled` и `mfaRequiredAt`; `AccountRepository` — `findMfaState`,
  `savePendingTotpSecret`, `enableMfa`, `disableMfa`, `consumeRecoveryCode`, `recordMfaEvent`,
  `markMfaRequired`.

### 1.3 Инфраструктура и API

- `AesGcmMfaSecretCipher`: AES-256-GCM, формат `v1:<iv>:<tag>:<ciphertext>`, ключ —
  `MFA_SECRET_KEY` или вывод из `JWT_ACCESS_SECRET`; `JoseMfaChallengeTokens`: JWT с
  `purpose = mfa_challenge` и сроком 5 минут. `JoseTokenIssuer.verify` отклоняет токены с
  `purpose`, поэтому challenge-токен нельзя подставить вместо access-cookie.
- `IdentityAccessTokenVerifier` кладёт в principal `mfaEnabled` из БД: включение и отключение
  проверки действуют сразу, без перевыпуска access-токена.
- `MfaService`: `status`, `setup` (секрет и `otpauthUri`), `verify` (подтверждение кода →
  `totpEnabledAt`, 10 резервных кодов, `MFA_ENABLED`), `disable` (код приложения или
  резервный; обязательной роли — `409 MFA_DISABLE_FORBIDDEN`).
- `MfaCodeVerifier`: сначала TOTP, затем резервный код — списание атомарное
  (`UPDATE … WHERE usedAt IS NULL`).
- `MfaChallengeUseCase`: обмен `challengeToken` + кода на сессию (`401 MFA_CHALLENGE_INVALID`
  на битый или просроченный токен, `401 MFA_CODE_INVALID` на неверный код, `MFA_FAILED` в журнал).
- `LoginUseCase` возвращает `LoginOutcome`: при включённой 2FA — `{ mfaRequired: true,
  challengeToken }` без сессии и без `lastLoginAt`.
- `AuthController`: `POST /api/auth/2fa/setup|verify|disable|challenge`; `login` отдаёт
  challenge без cookie; `GET /api/auth/me` добавил `mfa: { enabled, required, recoveryCodesLeft,
  requiredAt }`. `AuthService.setStaffRoles` ставит `mfaRequiredAt`, если новая роль в
  `MFA_ENFORCED_ROLES`.
- Конфиг: `MFA_ENFORCED_ROLES` (дефолт `ADMIN,MODERATOR,EDITOR,SHOP_OWNER,SHOP_FINANCE`,
  гипотеза до `D-16`, пустое значение выключает требование), `MFA_SECRET_KEY` (опционально).
- Kernel-гард `MfaGuard` + декоратор `@RequireMfa()`: роль берётся из `principal.roles` и
  `request.shopAccess`, без включённой 2FA критичный маршрут отвечает `403 MFA_REQUIRED`
  (`details.roles`). Помечены все 13 контроллеров `/api/admin/*`.
- `/api/auth/2fa/challenge` делит лимит входа (`RATE_LIMIT_LOGIN_PER_MINUTE`) по ключу `ip`.
- Онбординг бренда: шаг `TWO_FACTOR` теперь закрывается фактом 2FA владельца
  (`OnboardingService` спрашивает `AuthService.getAccount`), а не константой `false`.

### 1.4 Web

- `MfaPage` (`/2fa`, `AUTH-06`): статус проверки, «Включить 2FA» → ссылка `otpauth://` и
  секрет, подтверждение кода, показ 10 резервных кодов один раз, отключение по коду; для
  обязательной роли отключение закрыто пояснением.
- `AccountSecurityPage` (`/account/security`, `ACC-19`, вкладка «Безопасность» в кабинете):
  состояние 2FA, остаток резервных кодов, требование роли, ссылка на `/2fa`; смена пароля и
  сессии — плейсхолдер «этап 13.1».
- `LoginPage`: второй шаг входа — экран «Двухфакторная проверка» (`POST /api/auth/2fa/challenge`),
  возврат к форме пароля; формы получили разные `key`, чтобы React не переиспользовал
  uncontrolled-инпут как controlled.
- `AdminLayout`: баннер «Включить 2FA» при `session.mfa.required && !session.mfa.enabled`.
- `api/auth.ts` + `api/types.ts`: `LoginResponse = AuthResponse | MfaChallengeResponse`,
  `challengeMfa`, `setupMfa`, `verifyMfa`, `disableMfa`, `MfaStatus` в `MeResponse`.
- Тесты: `MfaPage.test.tsx` (3), `LoginPage.test.tsx` (3), `AccountSecurityPage.test.tsx` (2);
  фикстуры `MeResponse` в существующих тестах получили поле `mfa`.

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261228080000_mfa_totp/migration.sql`;
- `apps/api/src/modules/identity/domain/totp.ts` (+ `.spec.ts`), `recovery-code.ts` (+ `.spec.ts`),
  `mfa-policy.ts`, `ports/mfa-secret-cipher.ts`, `ports/mfa-challenge-tokens.ts`;
- `apps/api/src/modules/identity/infrastructure/aes-gcm-mfa-secret-cipher.ts`,
  `jose-mfa-challenge-tokens.ts`;
- `apps/api/src/modules/identity/application/mfa.service.ts` (+ `.spec.ts`),
  `mfa-code-verifier.ts`, `mfa-challenge.use-case.ts`, `dto/mfa.dto.ts`;
- `apps/api/src/shared/kernel/web/auth/mfa.guard.ts` (+ `.spec.ts`);
- `apps/api/test/e2e/auth-mfa.e2e-spec.ts`;
- `apps/web/src/features/auth/MfaPage.tsx` (+ `.test.tsx`), `LoginPage.test.tsx`,
  `apps/web/src/features/account/AccountSecurityPage.tsx` (+ `.test.tsx`);
- `docs/history/dev_stages/product-map-stage3.5.md` (этот отчёт).

Изменены: `prisma/schema/identity.prisma`, `shared/kernel/config/index.ts`,
`shared/kernel/web/auth/principal.ts`, `shared/kernel/web/rate-limit.guard.ts`,
`identity/domain/account.entity.ts`, `identity/domain/account.repository.ts`,
`identity/infrastructure/prisma-account.repository.ts`, `identity-access-token-verifier.ts`,
`jose-token-issuer.ts`, `identity/application/auth.service.ts`, `login.use-case.ts`,
`identity/identity.module.ts`, `identity/index.ts`, `identity/presentation/auth.controller.ts`,
все 13 `admin-*.controller.ts` (импорт `MfaGuard`/`RequireMfa`),
`shops/application/onboarding.service.ts`, `apps/api/test/env.ts`,
`apps/api/.env.example`; web — `api/auth.ts`, `api/types.ts`, `app/session.ts`,
`app/App.tsx`, `features/auth/LoginPage.tsx`, `features/account/AccountLayout.tsx`,
`features/admin/AdminLayout.tsx`, тесты-фикстуры `MeResponse`; документация — `docs/API.md`,
`docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `docs/DEMO.md`, `docs/TESTING.md`,
`docs/STATUS.md`, `docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`,
`apps/web/README.md`.

## 3. Решения

- **Секрет 2FA не лежит в plaintext**: `totpSecretEnc` — AES-256-GCM (`v1:…`), ключ из
  `MFA_SECRET_KEY` или вывод из `JWT_ACCESS_SECRET`, чтобы стенд поднимался без новой
  переменной. Версия в формате оставляет путь к ротации ключа.
- **Challenge-токен — отдельное назначение, а не access-токен.** Тот же секрет, но
  `purpose = mfa_challenge`; `JoseTokenIssuer.verify` отклоняет любой токен с `purpose`,
  поэтому подменить access-cookie подтверждением входа нельзя (проверено e2e).
- **Требование 2FA проверяет гард, а не use-case.** `MfaGuard` читает `MFA_ENFORCED_ROLES`
  из конфига и роли из `principal` и `request.shopAccess`; маршруты помечаются `@RequireMfa()`.
  В тестах флаг по умолчанию пуст (`test/env.ts`), спека этапа включает его через
  `overrideProvider(APP_CONFIG)` — существующие e2e админки не заводят 2FA каждому аккаунту.
- **`/api/studio/payouts` ещё нет** (этап 9.6): зацепка для роли бренда в гарде уже есть
  (`request.shopAccess.role`), на 9.6 достаточно пометить маршрут `@RequireMfa()`.
- **`required` в `GET /auth/me` считается по ролям API**, а не по роли команды бренда:
  `identity` не импортирует `shops`. Владельцу/финансам баннер и требование включит гард на
  маршрутах выплат.
- **2FA можно отключить только кодом** (TOTP или резервный) и нельзя — при обязательной роли
  (`409 MFA_DISABLE_FORBIDDEN`): `ACCF-04` называет проверку обязательной.
- **Повторный `setup` до подтверждения** переписывает секрет (старый ключ в приложении
  перестаёт работать) — так «Новый ключ» на `/2fa` работает без отдельного маршрута.
- **Отключение 2FA во время challenge**: если проверку сняли, пока шёл вход, `challenge`
  завершает вход по уже проверенному паролю (2FA теперь выключена — запрета нет).
- **Шаг `TWO_FACTOR` онбординга** закрывается фактом включённой 2FA владельца: константа
  `false` из этапа 3.3 заменена чтением аккаунта через публичный `AuthService`.

## 4. Заглушки

- `ST-15` (2FA): TOTP реализован на `node:crypto` (RFC 6238), внешний модуль не подключён —
  новых зависимостей нет; замена на проверенный модуль — по решению владельца.
- Новых заглушек нет; письма/уведомления этапа не требовались.

## 5. Проверки

- `npm run prisma:validate` — зелёный; миграция `mfa_totp` применена (`migrate deploy`), клиент
  сгенерирован.
- `npm run test:unit -w art-shop-backend -- src/modules/identity src/shared/kernel/web/auth` —
  13 файлов / 76 тестов зелёные.
- `npm run test:e2e -w art-shop-backend -- test/e2e/auth-mfa.e2e-spec.ts` — 7 тестов зелёные.
- `npm run api:check` — зелёный: eslint, depcruise (553 модуля, нарушений нет), tsc, unit
  89 файлов / 830 тестов, e2e/integration 51 файл / 353 теста.
- `npm run web:check` — зелёный: eslint, tsc, vitest 80 файлов / 357 тестов.

## 6. Ограничения и риски

- `MFA_ENFORCED_ROLES` по умолчанию включает staff: на стенде админка без 2FA сразу отвечает
  `403 MFA_REQUIRED` — это целевое поведение, включается баннером `/admin` и экраном `/2fa`.
  Список ролей и момент включения — решение владельца (`D-16`).
- Требование для владельца/финансов бренда действует на помеченных маршрутах; выплат ещё нет
  (этап 9.6), поэтому фактически сейчас проверяются только `/api/admin/*`.
- Повтор кода TOTP внутри 30-секундного окна не отслеживается (нет поля «последний шаг»):
  план §4.5.5 его не требует, а резервные коды одноразовые.
- Блокировка после серии неверных кодов не реализована — ограничивают rate limit
  (`RATE_LIMIT_LOGIN_PER_MINUTE`) и журнал `MfaEvent(MFA_FAILED)`.
- Смена пароля и список активных сессий (`ACC-19`, `P1`) — этап 13.1; на `/account/security`
  показан плейсхолдер.
- Ручной сценарий `DEMO.md` §8.15 автоматикой не заменяется — в браузере не прогонялся.
- Дрейф индекса `catalog.Product_reviewState_submittedAt_idx` (см. этап 3.4 §3) остаётся.

## 7. Следующий шаг

Этап 3.6 плана — отпуск, приостановка, закрытие бренда.
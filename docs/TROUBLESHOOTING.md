# Troubleshooting

## `401 UNAUTHORIZED` в браузере, хотя вход прошёл

- фронт и API должны быть на одном origin: в dev — через Vite-прокси `/api`,
  в проде — `/api` за reverse proxy;
- проверьте, что браузер отправляет cookie `access_token` (`HttpOnly`, `SameSite=Lax`);
- `CORS_ORIGINS` должен содержать origin фронта, если запросы идут напрямую;
- `JWT_ACCESS_SECRET` не менялся между перезапусками? Иначе старые токены невалидны.
  Старое имя `AUTH_DEV_JWT_SECRET` ещё читается как fallback.
- `401 INVALID_CREDENTIALS` на `/auth/login` — проверьте пару email/пароль; аккаунты,
  созданные до Gate 0, не имеют хеша и требуют пересоздания (`npm run seed:demo`).

## `503 MEDIA_UNAVAILABLE`

- не заданы `APP_PUBLIC_URL` (нужен локальному режиму) и полный набор S3
  (`S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `MEDIA_PUBLIC_BASE_URL`);
- выбран `MEDIA_STORAGE=s3`, но набор S3-переменных неполный — уберите переменную или
  заполните её (в `auto` без S3 включается локальный диск);
- при S3-режиме: контейнер MinIO не запущен (`docker compose up -d minio`, затем
  `npm run media:init`), проверьте `S3_ENDPOINT=http://localhost:9000` и
  `S3_FORCE_PATH_STYLE=true`.

## Загрузка фото падает на `PUT` в браузере

- режим S3: не выполнен `npm run media:init` — нет CORS-правила для `PUT` с
  `http://localhost:5173`;
- `content-type` в `PUT` не совпадает с тем, что был в `POST /api/media/uploads`;
- ссылка истекла (`MEDIA_UPLOAD_TTL_SECONDS`, 600 с) — запросите новый intent;
- режим `local`: `APP_PUBLIC_URL` не совпадает с адресом, по которому открыт API, —
  ссылка загрузки ведёт на другой хост, а подпись привязана к `content-type` и сроку.

## `401 INVALID_TOKEN` на каждом запросе

- access-JWT живёт 15 минут (`JWT_ACCESS_TTL`) — SPA обновляет его сама через
  `POST /api/auth/refresh`; если refresh не проходит, проверьте cookie `refresh_token`
  (`httpOnly`, `path=/api/auth`) и срок `JWT_REFRESH_TTL`;
- после рестарта БД/пересоздания аккаунта сессии могли остаться без аккаунта — войдите заново.

## `403 CSRF_TOKEN_INVALID`

- изменяющий запрос с cookie входа должен нести заголовок `x-csrf-token`, равный cookie
  `csrf_token`; SPA берёт его из `document.cookie` автоматически;
- сброс cookie в браузере лечит рассинхрон: `csrf_token` обновится на ближайшем `GET`.

## `429 RATE_LIMITED`

- сработал лимит (`RATE_LIMIT_*`, ответ содержит `Retry-After` и `details.retryAfterSeconds`);
- вход считается по `ip+email`, регистрация — по IP за час, остальное — общий лимит на IP;
- для e2e/нагрузочных прогонов поднимите лимиты в `.env` или выключите `RATE_LIMIT_ENABLED=false`;
- счётчики живут в памяти процесса и сбрасываются при рестарте API.

## `EMBEDDING_DIMENSIONS_MISMATCH`

- `EMBEDDING_DIMENSIONS` в `.env` не совпадает с `vector(N)` в БД;
- после миграции `embeddings_1024` должно быть `1024`;
- менять размерность можно только миграцией `ALTER TYPE vector(N)` с удалением старых
  векторов и повторным backfill.

## Поиск работает, но `degraded: true`

- нет `AI_BASE_URL`, `AI_API_KEY` или `EMBEDDING_MODEL`;
- AITunnel недоступен/таймаут 5 с/вернул неверную размерность;
- это штатная деградация до FTS, а не падение: проверьте ключи и сеть.

## «Похожие» пустые

- у товара ещё нет вектора: `npm run embeddings:backfill`, затем `npm run embeddings:status`;
- товар/мастерская скрыты или нет остатка — такие товары исключаются;
- порог `similar_threshold` в `platform.PlatformSetting` может быть слишком высоким
  (seed 0.55).

## `FAILED` у EmbeddingJob

`npm run embeddings:status` покажет `lastError`. После исправления причины:
`npm run embeddings:backfill` сбрасывает задачу в `PENDING`. 5 неудачных попыток —
задача `FAILED`, повторная правка товара создаёт новую.

## Prisma: `P1012` или клиент не туда сгенерировался

- URL базы живёт только в `prisma.config.ts`, не в `datasource`;
- `output` генератора считается от каталога схемы: из `prisma/schema/` нужен
  `../../src/generated/prisma`;
- `npm run prisma:generate`, затем `npm run build`.

## `EBADENGINE` при `npm install`

На Node 22.16 `@nestjs/schematics@12` объявляет более новый patch. На работу не влияет;
для CI/прода используйте Node 24 LTS. Не понижайте Prisma/Vitest ради предупреждения.

## e2e падают или очищают не ту базу

- `apps/api/test/env.ts` всегда подставляет `TEST_DATABASE_URL` или `art_shop_test`;
- не задавайте `TEST_DATABASE_URL` на `art_shop`;
- проверьте, что Postgres слушает `5433`: `docker compose ps`;
- `globalSetup` делает `TRUNCATE` тестовых таблиц — это ожидаемо.

## `docker compose up` не стартует Postgres

- уже существует контейнер `art_shop_pg` с тем же именем:
  `docker stop art_shop_pg; docker rm art_shop_pg` (данные в volume сохранятся, если
  использовался именованный volume);
- порт `5433` занят другим процессом: `Get-NetTCPConnection -LocalPort 5433`.

## `docker pull minio/minio` / `quay.io/minio/minio` недоступен

Если реестр Docker возвращает `pull access denied` или `401`, это ограничение окружения,
а не конфигурации приложения. Для локального демо можно поднять S3-совместимый `s3rver`
вне репозитория (в прод и в обычную разработку он не идёт):

```powershell
$dir = Join-Path $env:TEMP 'art-shop-s3rver'
New-Item -ItemType Directory -Force $dir | Out-Null
Push-Location $dir
npm init -y; npm i s3rver
# server.cjs: new S3rver({ port: 9000, address: '127.0.0.1', directory: './data' }).run()
node server.cjs
Pop-Location
```

В `apps/api/.env`: `S3_EMULATOR=true`, `S3_ACCESS_KEY_ID=S3RVER`, `S3_SECRET_ACCESS_KEY=S3RVER`,
`S3_ENDPOINT=http://localhost:9000`, `S3_FORCE_PATH_STYLE=true`, `MEDIA_PUBLIC_BASE_URL=http://localhost:9000/art-shop`.
В этом режиме `npm run media:init` может ругаться на `PutBucketPolicy` — это ожидаемо
(`s3rver` его не поддерживает), на загрузку фото это не влияет.

Для обычного окружения нужен доступ к Docker Hub/Quay либо заранее загруженный образ MinIO.

## API не видит `.env`

`dotenv` читает `.env` из **cwd воркспейса** `apps/api`. Запускайте команды из корня через
`npm run ... -w art-shop-backend` или из `apps/api`; не копируйте `.env` в корень.

## Windows/PowerShell

- команды с `$` (например, имена файлов Word) берите в одинарные кавычки;
- `Copy-Item`, `Remove-Item -LiteralPath` надёжнее `cmd /c`;
- в README команды даны для PowerShell, в отчётах этапов встречается bash.
## Письма не появляются в `.mail/`

- проверьте `MAIL_TRANSPORT=file`, `MAIL_OUTBOX_DIR` (по умолчанию `.mail/` рядом с API) и `NOTIFICATION_WORKER_ENABLED=true`;
- письмо создаётся в транзакции события (`auth.welcome` при регистрации) и отправляется воркером `NotificationOutboxWorker` (интервал 60 с);
- статус строки — `notifications.NotificationOutbox` (`PENDING`/`SENT`/`FAILED`), причина — в `NotificationLog`;
- `409 TRANSACTIONAL_TYPE_LOCKED` — попытка отключить транзакционный тип; `409 MARKETING_CONSENT_REQUIRED` — маркетинг без согласия (`D-03`).

## `503 MAINTENANCE_ACTIVE` на изменяющих запросах

- активно окно обслуживания (`platform.MaintenanceWindow`): чтение, `/health`, `/auth`, `/system` проходят всегда;
- проверьте `GET /api/system/status` (`maintenance`) и закройте окно через `POST /api/admin/system/maintenance` или дождитесь его окончания;
- состояние задаётся временем окна, а не флагом процесса — деплой не нужен; проверка кэшируется на 5 секунд.

## Таксономия: `seed:taxonomy`, `ATTRIBUTE_REQUIRED`, пустой фильтр

- порядок сидов: `seed:categories` → `seed:demo` → `seed:taxonomy`; `seed:taxonomy` идемпотентен (24 определения, 89 опций);
- `422 ATTRIBUTE_REQUIRED` (`details.missing`) — у товара не заполнены обязательные характеристики категории; проверьте `GET /api/taxonomy` и `includeDescendants` определения;
- `409 ATTRIBUTE_IN_USE` — определение/опция используется товарами; `409 ATTRIBUTE_CODE_TAKEN` — код уже занят в категории;
- пустой листинг по `attr[<код>]` — проверьте `isActive` категории и скрытых предков, а также `npm run search:rebuild` для проекции `SearchCategory`.
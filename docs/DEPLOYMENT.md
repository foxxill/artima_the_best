# Запуск и деплой (закрытый демо-стенд)

## 1. Режимы

| Режим | Что работает | Ограничение |
|---|---|---|
| `development` / `test` | всё, что описано в README и `docs/DEMO.md` | `PAYMENT_PROVIDER=fake`, rate limit в памяти процесса |
| `production` | **не запускается** | `loadConfig` намеренно бросает `FAKE_PAYMENTS_FORBIDDEN_IN_PRODUCTION` |

Стенд закрытый (демо). Для настоящего деплоя нужны: реальный
`PaymentProvider`, HTTPS, распределённый rate limit, бэкапы, секреты в vault и
security-review (см. `docs/SECURITY.md`, `docs/ROADMAP.md`). Вход уже использует
access-JWT (15 минут), refresh-сессии с ротацией, CSRF double-submit и rate limit в
памяти процесса. До этого `NODE_ENV=production` использовать нельзя.

API отдаёт базовые security headers (`X-Content-Type-Options`, `X-Frame-Options`,
`Referrer-Policy`, `Permissions-Policy`) на все ответы, включая ошибки; CSP и HSTS
выставляет reverse proxy (§5). Стенд закрытый: перед ним ставится reverse proxy с
`auth_basic` и/или allowlist по IP; Postgres и MinIO наружу не публикуются (см. §5 и
`docs/SECURITY.md`).

## 2. Локальная инфраструктура

`docker-compose.yml` в корне поднимает Postgres 18 + pgvector (`art_shop_pg`) и MinIO
(`art_shop_minio`):

```powershell
docker compose up -d postgres minio
docker compose ps
```

Если реестр Docker недоступен и `minio/minio` не скачивается, для локального демо можно
использовать S3-совместимый `s3rver` (см. `docs/DEMO.md`). Это только fallback для разработки,
не production-хранилище.

Если контейнер `art_shop_pg` уже создан вручную (старый README), сначала остановите и
удалите его либо используйте `docker start art_shop_pg`. Compose и ручной контейнер с
одним именем одновременно не запустятся.

## 3. Переменные и секреты

- шаблон: `apps/api/.env.example`;
- единственное место секретов: `apps/api/.env` (в git не попадает);
- `JWT_ACCESS_SECRET` — не короче 32 символов (старый `AUTH_DEV_JWT_SECRET` — fallback);
- `DATABASE_URL` — PostgreSQL с pgvector, порт `5433` в dev;
- `TEST_DATABASE_URL` — отдельная БД для e2e (по умолчанию `art_shop_test`);
- `S3_*` + `MEDIA_PUBLIC_BASE_URL` — обязательны для загрузки фото в проде; без них
  `MEDIA_STORAGE=auto` переключается на локальный диск (`MEDIA_LOCAL_DIR`), это только для
  разработки и одного инстанса — в проде задайте `MEDIA_STORAGE=s3`;
- `AI_BASE_URL`, `AI_API_KEY`, `EMBEDDING_MODEL` — без них поиск деградирует в FTS,
  воркер не запускается, `similar` работает по уже сохранённым векторам;
- разбор поискового запроса (этап 5.1): `AI_SEARCH_QUERY_TTL_DAYS` (по умолчанию 30) —
  срок жизни `ai.SearchQuery`, `AI_SEARCH_TYPO_THRESHOLD` (0.4) — порог сходства триграмм
  `pg_trgm` для исправления опечаток; расширение `pg_trgm` создаёт миграция `ai_search_queries`;
- визуальный поиск (этап 5.2): `AI_IMAGE_REFERENCE_TTL_DAYS` (30, `D-15`) — срок жизни
  референса `ai.ImageReference` и его файла, `AI_IMAGE_CLEANUP_BATCH` (50) — сколько
  истёкших референсов удаляет один проход `SearchMaintenanceWorker`, `GUEST_SESSION_TTL_DAYS`
  (30) — срок cookie `guest_session` (анонимный поиск по фото). Файлы референсов лежат под
  `media/private/*`: политика бакета (`npm run media:init`) отдаёт публично только
  `media/public/*`, локальный режим отдаёт `GET /api/media/files/*` только для `media/public/*`;
- история AI и приватность (этап 5.4, `D-15`): `AI_HISTORY_TTL_DAYS` (180) — срок жизни
  запросов и референсов вошедшего пользователя (у гостя — `AI_SEARCH_QUERY_TTL_DAYS` и
  `AI_IMAGE_REFERENCE_TTL_DAYS`), `AI_TRAINING_OPT_IN_DEFAULT` (`false`) — согласие на обучение
  моделей по умолчанию: opt-in выключен, пока пользователь не включил его в кабинете;
- оплата на стенде — канон: `PAYMENT_PROVIDER=fake`, `PAYMENT_FAKE_MODE=manual`,
  `PAYMENT_FAKE_UI=sbp`; `auto` — только тесты/CI, `dev` — локальная отладка
  (`/dev/pay/:id`); после смены режима перезапустите API. В БД провайдер всегда `fake`;
- верификация бренда (этап 3.3): `VERIFICATION_PROVIDER=fake` — заглушка `ST-03` до решения
  `D-09`; `VERIFICATION_FAKE_MODE=auto` подтверждает проверку сразу, `manual` — ждёт решения
  в кабинете бренда (`POST /api/studio/verification/refresh` с `action`). В БД провайдер всегда
  `fake`; `NODE_ENV=production` с fake-верификацией не стартует;
- письма (этап 0.4): `MAIL_TRANSPORT=file` — заглушка `ST-01` до решения `D-09`; письма
  пишутся в `MAIL_OUTBOX_DIR/*.eml` (по умолчанию `.mail/` рядом с API, каталог в git не
  попадает) и открываются почтовым клиентом. `MAIL_FROM` — заголовок `From`. Воркер
  `NotificationOutboxWorker` включается `NOTIFICATION_WORKER_ENABLED` (на лишних инстансах
  выключите); `NOTIFICATION_BATCH_SIZE`, `NOTIFICATION_MAX_ATTEMPTS` и
  `NOTIFICATION_RETRY_BASE_SECONDS` задают пачку, лимит попыток и экспоненциальную задержку.
- модерация листинга (этап 2.3): `MODERATION_RISK_CATEGORY_SLUGS` — слаги риск-категорий
  через запятую (по умолчанию `ukrasheniya,svechi,kollektsionnoe`),
  `MODERATION_NEW_SHOP_LIMIT` — сколько первых товаров бренда идут через ручную проверку
  (`10`, `0` выключает правило), `MODERATION_REVIEW_DEADLINE_HOURS` — срок решения в часах (`24`).
- юридическая модель продаж (этап 4.3, `PDP-04`): `PAYMENT_LEGAL_MODEL=brand|operator`
  (по умолчанию `brand` — продавец бренд, оператор-агент) задаёт пометку о налогах в карточке
  товара: «НДС включён в цену» или «НДС рассчитывается при оформлении». Гипотеза до решения
  `D-01` (ADR-0009); смена решения — смена значения, не кода.
- редакция (этап 4.5): `EDITORIAL_SELECTION_TTL_DAYS` — срок метки «Выбор редакции» в днях
  (`60`, гипотеза до решения `D-17`); `EDITORIAL_WORKER_ENABLED` — воркер
  `EditorialMaintenanceWorker` (снимает просроченные метки и убирает недоступные товары из
  подборок; на лишних инстансах выключите).

## 3.1 Карта будущих переменных (ещё не читаются кодом)

Эти переменные появятся в этапах программы продуктовой карты. **Сейчас их нет в коде**: список
нужен, чтобы ни одна новая переменная не появилась в реализации без строки здесь и в
`apps/api/.env.example`. Значения по умолчанию — гипотезы до решений `D-01…D-20`
([`decisions/0009-marketplace-legal-and-money-model.md`](decisions/0009-marketplace-legal-and-money-model.md));
статус «ждёт» означает, что переменная вводится только вместе с соответствующим этапом.

| Группа | Переменные (план) | Зачем | Этап | Решение |
|---|---|---|---|---|
| `PAYMENTS_*` | `PAYMENT_MODE` (`fake`), `PAYMENT_CAPTURE_MODE` (`immediate`/`on_accept`), `PAYMENT_WEBHOOK_SECRET`, `PAYMENT_RETURN_URL` | выбор провайдера, момент списания | 6.4 | `D-08`, `D-09` |
| `PAYOUTS_*` | `PAYOUT_HOLD_DAYS_NEW` (14), `PAYOUT_HOLD_DAYS_TRUSTED` (7), `PAYOUT_SCHEDULE` (`weekly`), `PAYOUT_MIN_AMOUNT_MINOR` (100000), `PAYOUT_PROVIDER` (`manual`) | hold, график, минимум, исполнение | 9.3 | `D-11`, `D-09` |
| `KYC_*` | `KYC_API_KEY`, `KYC_WEBHOOK_SECRET`, `KYC_AUTO_APPROVE` (`false`) | ключи и вебхуки реального провайдера верификации | 3.3 → после `D-09` | `D-09` |
| `MFA_*` | `MFA_ENFORCED_ROLES` (`shop_owner,finance,staff`), `MFA_ISSUER`, `MFA_BACKUP_CODES_COUNT` (10) | 2FA по ролям | 3.5 | `D-16` |
| `TAX_*` | `TAX_DEFAULT_RATE_BPS` (0), `TAX_RECEIPT_ENABLED` (`false`), `TAX_KKT_PROVIDER` (`none`) | налоги и чеки | 9.5 | `D-01`, `D-05` |
| `LOGISTICS_*` | `LOGISTICS_PROVIDER` (`manual`), `LOGISTICS_API_KEY`, `LOGISTICS_TRACKING_URL_TEMPLATE` | перевозчики и трекинг | 7.3 | `D-09` |
| `TRUST_*` | `TRUST_AUTO_ACTION_ENABLED` (`false`), `TRUST_HEALTH_THRESHOLDS_JSON`, `TRUST_FOUR_EYES_REQUIRED` (`true`), `CATEGORY_RESTRICTIONS_ENABLED` (`false`) | автосанкции, пороги здоровья, четыре глаза, ограничения категорий | 10.3–10.5 | `D-04`, `D-13` |
| `PLATFORM_*` | `PLATFORM_WORKER_ENABLED` (`true`), `MAINTENANCE_AUTO_ENABLED` (`false`), `SYSTEM_BANNER_CACHE_SECONDS` (60) | флаги, баннер, обслуживание по расписанию | 0.3 | — |
| `SEARCH_*` (расширение) | `SEARCH_FACETS_ENABLED` (`true`), `SEARCH_EDITORIAL_WEIGHT_DECAY_DAYS` (60) | фасеты атрибутов и ротация метки редакции | 1.3, 4.5 | `D-17` |
| `PRODUCT_PUBLISH_*` | `PRODUCT_PUBLISH_WORKER_ENABLED` (**уже есть**, `true`) | отложенная публикация (реализовано в «Кабинетах v1», этап 7) | 7 | — |

`MAIL_*` и `NOTIFICATION_*` перешли из этой таблицы в §3 (этап 0.4): читаются
`MAIL_TRANSPORT=file`, `MAIL_FROM`, `MAIL_OUTBOX_DIR` и четыре `NOTIFICATION_*`. Переменные
реального провайдера (`MAIL_SMTP_URL`, `MAIL_API_KEY` или API-ключ выбранного сервиса)
появятся вместе с `D-09` — как новая строка этой таблицы, без изменения домена.
`VERIFICATION_PROVIDER` и `VERIFICATION_FAKE_MODE` перешли в §3 (этап 3.3): заглушка KYC
`ST-03` работает без ключей, ключи реального провайдера — строка `KYC_*` выше.
`PAYMENT_LEGAL_MODEL` перешла в §3 (этап 4.3): пометка о налогах в карточке товара (`PDP-04`).

Правила:

- переменная попадает в код только вместе с записью в этой таблице и в `apps/api/.env.example`;
- в тестах и CI внешние адаптеры всегда выключены (`*_WORKER_ENABLED=false`, провайдеры `fake`);
- чтение переменных — только через `shared/kernel/config` с zod-схемой и дефолтом;
- значение по умолчанию не должно быть секретом и не должно включать платные вызовы.

## 4. Порядок выкладки (demo)

```powershell
docker compose up -d postgres minio
npm ci
npm run api:build
npm run migrate:deploy
npm run seed:categories
npm run media:init          # один раз на бакет
npm run api:start           # API :${PORT} (по умолчанию 3000; здесь — 3100)
# отдельный процесс/терминал:
npm run web:build           # статика в apps/web/dist
npm run seed:demo           # требует запущенного API; SMOKE_BASE_URL, если PORT не 3000
npm run seed:taxonomy       # словарь характеристик и бэкфилл демо-товаров; идемпотентно
```

Для разработки вместо `api:start` + отдельного web — `npm run dev` (concurrently).
Проверьте, что `VITE_API_PROXY_TARGET` (web) и `SMOKE_BASE_URL` (seed/smoke-скрипты)
указывают на тот же порт, что `PORT` в `apps/api/.env`. После `seed:demo` полезно
выполнить `npm run embeddings:status` (для демо — `docs: 58`, `vectors: 58`, `DONE 58`).
`seed:taxonomy` идёт после `seed:demo` (заполняет характеристики существующих товаров) и
безопасен при повторном запуске: определения и опции upsert-ятся, значения не перезаписываются.

## 5. Reverse proxy

Фронт и API обязаны быть на одном сайте, иначе браузер не отправит `SameSite=Lax` cookie.
Пример Nginx для закрытого стенда: базовые security headers API, CSP/HSTS и закрытие
доступа на уровне прокси (своих `add_header` в `location` нет — иначе Nginx перестанет
наследовать заголовки `server`):

```nginx
server {
  listen 443 ssl;
  server_name shop.example.com;
  server_tokens off;
  client_max_body_size 12m;          # локальные медиа: лимит 10 МБ + запас

  # Закрытый стенд: статика и /api/ только после входа или из allowlist.
  auth_basic "Artima demo";
  auth_basic_user_file /etc/nginx/.htpasswd;
  # Вариант с allowlist вместо basic-auth:
  # allow 203.0.113.0/24;
  # deny all;

  # CSP/HSTS — только на прокси и только по HTTPS.
  add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
  add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" always;
  add_header X-Content-Type-Options nosniff always;
  add_header X-Frame-Options DENY always;
  add_header Referrer-Policy strict-origin-when-cross-origin always;
  add_header Permissions-Policy "camera=(), microphone=(), geolocation=()" always;

  location /api/ {
    proxy_pass http://127.0.0.1:3000;   # порт API (PORT)
    proxy_set_header Host $host;
    proxy_set_header X-Request-Id $request_id;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  }

  # Sitemap и robots.txt собираются из БД (этап 4.7): отдаём их по корневым адресам.
  location = /sitemap.xml {
    proxy_pass http://127.0.0.1:3000/api/sitemap.xml;
    proxy_set_header Host $host;
  }

  location = /robots.txt {
    proxy_pass http://127.0.0.1:3000/api/robots.txt;
    proxy_set_header Host $host;
  }

  location / {
    root /var/www/art-shop;
    try_files $uri /index.html;
  }
}
```

SPA собрана в `apps/web/dist`, API слушает `:3000`. `CORS_ORIGINS` в проде нужен только
если фронт обращается к API напрямую с другого origin (обычно не нужен).

Пояснения к конфигу:
- API уже отдаёт четыре базовых заголовка сам (`security-headers.middleware.ts`); дублирование
  в Nginx безопасно и нужно для статики SPA, которой API-заголовки не достаются;
- CSP: `style-src 'unsafe-inline'` нужен для inline-стилей React, `img-src ... https:` — для
  медиа из S3/CDN (сузьте до конкретного домена стенда); `frame-ancestors 'none'` дублирует
  `X-Frame-Options: DENY` для современных браузеров. После правок проверьте консоль браузера
  на нарушения CSP;
- `auth_basic` закрывает весь `server`, включая `/api/health`: снаружи health недоступен,
  проверка идёт изнутри allowlist (или локально с `127.0.0.1`). Для allowlist-варианта оставьте
  только `allow`/`deny` и проверьте, что без разрешённого IP сайт не открывается;
- HSTS отправляйте только после того, как стенд стабильно работает по HTTPS;
- `WEB_PUBLIC_URL` в `apps/api/.env` должен совпадать с публичным адресом сайта: из него
  строятся абсолютные ссылки `sitemap.xml` и строка `Sitemap:` в `robots.txt` (этап 4.7).
  Без `location = /sitemap.xml` и `location = /robots.txt` SPA отдаст по этим адресам
  `index.html` — поисковик не увидит карту сайта.

## 6. Медиа

- `npm run media:init` создаёт бакет, CORS для `PUT` с `CORS_ORIGINS` и публичное чтение
  `media/public/*`;
- исходники (`media/source/*`) приватны и удаляются после `READY`;
- производные (`full/card/thumb`) публичны через `MEDIA_PUBLIC_BASE_URL`;
- presigned `PUT` не ограничивает `content-length`: лимит 10 МБ проверяется на `complete`
  по `HEAD`; в проде дополнительно нужен bucket policy/лимит на стороне хранилища;
- `DELETE /api/media/:id` удаляет файл, не привязанный к товару (`409 MEDIA_IN_USE` иначе);
  `MediaCleanupWorker` убирает незавершённые (`MEDIA_PENDING_RETENTION_MINUTES`) и осиротевшие
  `READY`-файлы (`MEDIA_READY_ORPHAN_RETENTION_HOURS`, интервал `MEDIA_CLEANUP_INTERVAL_MINUTES`).

## 7. Воркеры

- `EmbeddingWorker` живёт в процессе API, пачка 5, интервал 2 с, `SKIP LOCKED`;
  `EMBEDDING_WORKER_ENABLED=false` отключает его на лишних инстансах;
- при рестарте задачи `RUNNING` старше 10 минут возвращаются в `PENDING`;
- `OrderExpiryWorker` раз в минуту отменяет `PENDING_PAYMENT` старше
  `PAYMENT_TTL_MINUTES` и освобождает «осиротевшие» резервы;
- `PAYMENT_EXPIRY_WORKER_ENABLED=false` — для тестов/ручных прогонов;
- `MediaCleanupWorker` (`media`) чистит незавершённые и осиротевшие файлы,
  `MEDIA_CLEANUP_WORKER_ENABLED=false` отключает его;
- maintenance по модулям: `SearchMaintenanceWorker` (`search` — TTL сигналов, задач эмбеддинга
  и разборов запросов `ai.SearchQuery`) и `OrderMaintenanceWorker` (`orders` — старые `Checkout`
  без заказов); включаются `SEARCH_MAINTENANCE_WORKER_ENABLED` /
  `ORDER_MAINTENANCE_WORKER_ENABLED`, интервал — `MAINTENANCE_INTERVAL_MINUTES`, ретеншены —
  `USER_INTERACTION_RETENTION_DAYS`, `EMBEDDING_JOB_RETENTION_DAYS`, `CHECKOUT_RETENTION_DAYS`
  (разборы запросов живут по своему `expiresAt`). Каждый воркер пишет только в свою схему.

## 8. Миграции и векторы

- `npm run migrate:deploy` — только вперёд, `db push` запрещён;
- `prisma migrate dev --create-only`, затем ручная правка своей миграции;
- `EMBEDDING_DIMENSIONS` должен совпадать с `vector(N)` в БД; расхождение — отказ старта;
- смена модели/размерности: миграция `ALTER TYPE vector(N)`, удаление старых векторов,
  повторная постановка задач (`npm run embeddings:backfill`);
- после `seed:demo` — `npm run embeddings:backfill` или ожидание воркера.

## 9. Наблюдаемость и сбои

- `/api/health` — процесс жив; `/api/health/ready` — доступна БД;
- логи Nest Logger; `LOG_LEVEL` пока зарезервирован, структурированные pino-логи — после MVP;
- при падении процесса checkout/idempotency: просроченные `IdempotencyRecord` сбрасываются
  через `IN_PROGRESS_TTL` (10 минут) и чистятся раз в минуту;
- `npm run embeddings:status` — счётчики задач/векторов и последние `FAILED`.

## 10. Бэкапы

Минимум: ежедневный `pg_dump` базы `art_shop` и версионирование S3-бакета. Векторы можно
пересчитать из документов, но заказы, остатки и платежи — нет.

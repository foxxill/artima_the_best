# artima — маркетплейс вещей с характером (MVP)

Монорепозиторий на npm workspaces:

| Пакет | Что это |
|---|---|
| `apps/api` | backend: NestJS 12, Prisma 7, ESM, PostgreSQL 18 + pgvector |
| `apps/web` | frontend: Vite 8 + React 19 + TypeScript + Tailwind 4 |

Документация:

- `docs/ARCHITECTURE-MVP.md` — объём MVP, схема данных, этапы 0–7 и их DoD;
- `docs/ARCHITECTURE-0.0.md` — целевая архитектура (baseline 3.0);
- `docs/API.md` — контракт HTTP API, ошибки и идемпотентность;
- `docs/DEMO.md` — runbook демо-стенда на 10–15 минут;
- `docs/DEPLOYMENT.md` — запуск, Docker, reverse proxy и ограничения деплоя;
- `docs/TESTING.md` — уровни тестов и тестовая БД;
- `docs/TROUBLESHOOTING.md` — типовые ошибки окружения;
- `docs/SECURITY.md` — модель безопасности MVP;
- `docs/DATA-MODEL.md` — карта схем и таблиц;
- `docs/ROADMAP.md` — что делать после MVP;
- `docs/dev_stages/stage0.md` … `stage10.md` — отчёты по закрытым этапам;
- `docs/reports/02-architecture-overview.md` — архитектура и строение проекта: папки, слои,
  модули, их связи, модель данных, API, фронтенд;
- `CONTRIBUTING.md` — правила кода, миграций и проверок.

**Пути в документации указаны относительно `apps/api`** (`src/`, `prisma/`, `test/`), потому что она
писалась до переноса в монорепозиторий.

## Требования

- Node.js `>=22.12 <25` (проверено на 22.16.0; для прода/CI рекомендуется Node 24 LTS);
- npm 11+;
- Docker (Compose) с Postgres 18 + pgvector на порту `5433` (контейнер `art_shop_pg`);
- Docker-контейнер MinIO `art_shop_minio` на портах `9000/9001` — для загрузки фото товара.

> **Важно:** MVP работает только в development/demo. `NODE_ENV=production`
> намеренно завершается ошибкой, пока не реализованы настоящий вход и платежи
> (`DEV_AUTH_FORBIDDEN_IN_PRODUCTION`, `FAKE_PAYMENTS_FORBIDDEN_IN_PRODUCTION`).
> Не используйте `npm run api:start` как production-деплой.

## Первый запуск

```powershell
# 1. Инфраструктура: Postgres 18 + pgvector и MinIO
docker compose up -d postgres minio
```

Если контейнер `art_shop_pg` уже создан вручную (старый README), compose с тем же именем
не запустится. В этом случае используйте существующий Postgres и отдельно поднимите MinIO:

```powershell
docker start art_shop_pg
docker compose up -d minio
```

```powershell
# 2. Зависимости и конфиг
npm install
Copy-Item apps/api/.env.example apps/api/.env    # затем вписать секреты

# 3. Схема и справочники
npm run api:build                                # prisma generate + tsc
npm run migrate:deploy
npm run seed:categories

# 4. API + web (в первом терминале)
npm run dev

# 5. Демо-данные (во втором терминале; нужен запущенный API)
#    Пароль демо-аккаунтов — DEMO_PASSWORD (по умолчанию demo-password-123).
npm run seed:demo                                # покупатель, 6 мастерских и 58 товаров

# 6. Медиа: бакет, CORS и публичное чтение производных
npm run media:init
```

Медиа (фото товара) поднимается отдельно — см. раздел «Медиа» ниже: контейнер MinIO и
`npm run media:init` до первой загрузки. Без `S3_*` API стартует, но эндпоинты загрузки
отвечают `503 MEDIA_UNAVAILABLE`.

`apps/api/.env` — единственное место секретов (`DATABASE_URL`, `JWT_ACCESS_SECRET`, ключи AI).
В git он не попадает, в репозитории лежит только `apps/api/.env.example`.

Frontend ходит на `/api` через прокси Vite (`apps/web/vite.config.ts`), поэтому cookie остаётся
same-origin и CORS в разработке не участвует. Страницы: витрина artima с hero-манифестом,
рейлом категорий, коллекциями и сортировкой, карточка товара с «похожими», витрина мастерской,
вход и регистрация по email+паролю, профиль, кабинет мастера (товары с загрузкой фото,
публикация, снятие/архив/скрытие, остатки, редактирование товара и настроек).

## Витрина artima

Каталог — не «всё подряд», а отобранная витрина: `artima*` с девизом «Вещи с характером.
Без компромиссов». Верхний уровень категорий задаётся seed-скриптом:

```
Одежда и аксессуары · Товары для дома и рабочего пространства ·
Кастомизируемые и персонализированные товары · Эстетичные товары для повседневности ·
Коллекционные и лимитированные серии
```

В шапке и рейле верхние группы показываются коротко (`Дом и работа`, `Кастомизация`,
`Повседневность`, `Коллекционное`), полное название видно в заголовке выбранной категории
и в подвале. `Аксессуары` больше не отдельный верхний уровень — их подкатегории входят
в «Одежду и аксессуары»; старый `?category=aksessuary` теперь отдаёт `404`.

- **Коллекции** — это теги товара, а не категории: `лимит`, `кастом`, `ручная работа`.
  `GET /api/products?tags=лимит,кастом` использует OR-семантику и регистронезависим;
- **Сортировка**: `sort=new` (по умолчанию), `price_asc`, `price_desc`; keyset-курсор версии
  `v2` хранит ключ своей сортировки, старые курсоры `publishedAt|id` продолжают работать;
- элемент листинга отдаёт `tags`, `category { slug, name }` и `leadTimeDays` — из них карточка
  строит бейджи `NEW`, `лимит`, `кастом`, `под заказ`;
- бренд-токены (палитра, шрифты, радиусы) живут в `apps/web/src/styles.css` (`@theme`), шрифты
  `Unbounded` + `Inter` подключены в `apps/web/index.html` с системным fallback;
- seed демо: 6 мастерских — керамика, текстиль, свечи, `shum-i-bukvy` (одежда и принты),
  `vtoraya-zhizn` (аксессуары и коллекционное), `tihie-veshchi` (кастомизация и повседневность).

## Команды (из корня)

| Команда | Что делает |
|---|---|
| `npm run dev` | API (watch) и Vite dev-сервер одновременно |
| `npm run api:dev` / `npm run web:dev` | только API / только фронтенд |
| `npm run api:build` / `npm run api:start` | сборка и запуск собранного API (development/demo; не production) |
| `npm run web:build` | `tsc --noEmit` + `vite build` в `apps/web/dist` |
| `npm run check` | lint + depcruise + `tsc` + unit + e2e/integration API (нужна БД) |
| `npm run check:all` | `check` для API и `web:check` (lint + tsc + vitest) |
| `npm run api:test` / `npm run web:test` | тесты только API / только web |
| `npm run lint`, `npm run typecheck` | статические проверки обоих приложений |
| `npm run prisma:generate` | пересобрать Prisma Client |
| `npm run migrate:dev` / `npm run migrate:deploy` | миграции Prisma |
| `npm run prisma:validate` | проверка схемы без применения миграций |
| `npm run seed:categories` | идемпотентный справочник категорий |
| `npm run seed:demo` | демо-мастерские и товары (идемпотентно, нужен запущенный API) |
| `npm run media:init` | бакет MinIO, CORS для загрузки и публичное чтение производных |
| `npm run embeddings:backfill` | поставить задачи пересчёта всем опубликованным товарам (токены тратятся только при изменении документа) |
| `npm run embeddings:status` | счётчики задач, документов и векторов + последние `FAILED` |
| `npm run search:rebuild` | одноразовый backfill `search.ProductSearchDoc` из `catalog` (миграция данных) |
| `npm run smoke:stage1` / `npm run smoke:stage2` | ручные smoke-проверки на запущенном API |

e2e и интеграционные тесты используют отдельную базу `art_shop_test`: она создаётся и мигрирует
автоматически в `globalSetup` (`TEST_DATABASE_URL` переопределяет адрес). Не направляйте
`TEST_DATABASE_URL` на dev-базу `art_shop`: перед прогоном таблицы очищаются.

## Авторизация и cookie

Gate 0: `POST /api/auth/register` и `POST /api/auth/login` принимают email+пароль (argon2id),
JWT живёт в `httpOnly` cookie `access_token` (`SameSite=Lax`, 7 дней, `JWT_ACCESS_TTL`).
Refresh/CSRF/rate-limit пока нет — это осознанное отклонение Gate 0, закрывается в Gate 2
(`docs/ROADMAP.md`). `NODE_ENV=production` с `PAYMENT_PROVIDER=fake` намеренно не стартует.

В dev фронтенд проксирует `/api` на `http://localhost:3000`, поэтому cookie остаётся
same-origin и CORS не нужен. В проде фронт и API должны жить на одном сайте (`/api` за
реверс-прокси), иначе браузер не отправит cookie.

## Медиа (фото товара)

Фото грузится **напрямую в S3/MinIO** по presigned URL, через API идёт только метаданные:
`POST /api/media/uploads` → `PUT` в хранилище → `POST /api/media/:id/complete`. Сервер проверяет
реальный формат через `sharp`, перекодирует в webp (`full` ≤ 2000 px, `card` 800, `thumb` 320) и
удаляет исходник, чтобы не раздавать EXIF.

MinIO в разработке (уже описано в `docker-compose.yml`):

```powershell
docker compose up -d minio
npm run media:init    # бакет, CORS для PUT с :5173, публичное чтение media/public/*
```

Переменные `S3_*`, `MEDIA_PUBLIC_BASE_URL` — в `apps/api/.env.example`; без них API стартует, но
эндпоинты загрузки отвечают `503 MEDIA_UNAVAILABLE`. Лимиты: 10 МБ на файл, 10 фото на товар,
JPEG/PNG/WebP/AVIF. Внешние ссылки (`imageUrls`) остаются как legacy: сервер по ним не ходит.
Полный контракт — `docs/API.md`.

`DELETE /api/media/:id` удаляет файл, если он не привязан к товару; иначе — `409 MEDIA_IN_USE`.
Привязки хранятся в `media.MediaUsage`: `media` не читает `catalog.*`, а `catalog` синхронизирует
usage через публичный API `MediaService.syncProductMedia`. `MediaCleanupWorker` убирает
незавершённые и осиротевшие файлы, не выходя за схему `media`.

## Векторы (этап 3)

Публикация или правка товара ставит задачу `EmbeddingJob` в **той же транзакции**, что и запись
товара. Воркер в процессе API (пачка 5, интервал 2 с) собирает документ из названия, категории,
материалов, тегов, описания и вариантов, считает `sourceHash` и вызывает `embed-5-fast` в AITunnel
только если документ изменился. Вектор — `vector(1024)` (`embed-5-fast` с `dimensions: 1024`),
запись в `search.ProductEmbedding`.

- цена и остаток в документ не входят: их правка **не создаёт задачу** и не тратит токены,
  обновляется только проекция `search.ProductSearchDoc` (цена, наличие, видимость);
- повторный пересчёт с тем же `sourceHash` закрывает задачу без вызова модели;
- 5 неудачных попыток → `FAILED` с текстом ошибки в `lastError` (видно в `embeddings:status`);
- без `AI_BASE_URL`/`AI_API_KEY`/`EMBEDDING_MODEL` приложение стартует, задачи копятся `PENDING`,
  воркер не запускается. `EMBEDDING_WORKER_ENABLED=false` выключает его на лишних инстансах.

Проверка после запуска API:

```powershell
npm run embeddings:backfill    # задачи всем опубликованным товарам
npm run embeddings:status      # DONE, число векторов, ошибки
```

Поиск и «похожие» — этап 4, ниже; рекомендации — этап 7, в конце.

## Поиск и «похожие» (этап 4)

`GET /api/search?q=плед` считает эмбеддинг запроса той же моделью, что и документы, и делает
точный перебор по косинусу (`1 - (embedding <=> $1)`): до 5–10k товаров HNSW не нужен.

- фильтры: `category` (поддерево по `path`), `minPriceMinor`/`maxPriceMinor`, `inStock`;
  только товары витринных (не скрытых, не `SUSPENDED`) мастерских;
- скрытые, снятые и неопубликованные товары в выдачу не попадают;
- выдача — top-N по близости без пагинации; пустой `q` → `400 VALIDATION_ERROR`;
- **деградация**: если AI недоступен (нет ключа, сеть, таймаут 5 с, неверная размерность),
  поиск переходит на `to_tsvector('russian', document)` + GIN-индекс и отвечает `degraded: true`,
  а не `500`;
- `GET /api/products/:id/similar?limit=6` — по сохранённому вектору, модель не вызывается.
  Порог `similar_threshold` живёт в `platform.PlatformSetting` (seed `0.55`, подобран на демо-данных:
  пары одного типа дают 0.6–0.77, разнотипные — 0.2–0.5) и меняется без релиза; сам товар,
  скрытые и товары без остатка исключены.

С этапа 12 `search` self-contained: `catalog` отдаёт снимок товара через `SearchProjection.apply`,
`search` хранит `ProductSearchDoc`, категории и сигналы корзины/заказов у себя. Runtime-SQL
не читает `catalog.*`/`cart.*`/`orders.*`; границу проверяет `search-schema-isolation.spec.ts`.
Для существующих данных после миграции: `npm run search:rebuild`.

Порядок на демо-данных: `npm run seed:demo`, затем `npm run embeddings:backfill` (или подождать
воркер) — без векторов поиск работает только в режиме `degraded`. UI: поиск в шапке, результаты
на `/?q=...` с теми же фильтрами, плашка «AI-поиск недоступен» и блок «Похожие товары» в карточке.

## Корзина (этап 5)

Корзина хранится в БД и доступна только после входа: `GET /api/cart`, `POST /api/cart/items`
`{ variantId, qty }`, `PATCH /api/cart/items/:id`, `DELETE /api/cart/items/:id`, `DELETE /api/cart`.
Слияния с `localStorage` в MVP нет.

- в `CartItem` лежат снимки названия, варианта, цены и обложки для быстрого рендера; checkout
  всё равно перечитывает каталог;
- qty ограничено 1–10 сервисом и CHECK в БД; повторное добавление увеличивает количество;
- корзина **не резервирует** остатки;
- при каждом чтении доступность пересчитывается: скрытый/снятый товар, неактивный вариант,
  скрытая мастерская или нехватка остатка дают `isAvailable: false`, позиция остаётся до удаления;
- товары из разных мастерских группируются в UI; оформление заказа — этап 6, см. ниже.

UI: кнопка «В корзину» в карточке, счётчик в шапке и страница `/cart`.

Правила кода (`apps/api`): ESM с `.js` в относительных импортах, деньги только в копейках с
суффиксом `Minor`, репозитории — abstract class, Prisma — только в `infrastructure`.
`npm run check` должен быть зелёным до коммита.

## Заказы и checkout (этап 6)

Checkout требует входа и заголовок `Idempotency-Key`. Один checkout создаёт по одному
заказу на каждую мастерскую; позиции и цены фиксируются снимками, остатки резервируются
в той же транзакции.

- `POST /api/checkout` — тело `{ contactName, contactPhone, delivery[], notes? }`,
  `delivery[] = { shopId, method: 'pickup' | 'shipping', address? }`;
- `GET /api/orders`, `GET /api/orders/:id`, `POST /api/orders/:id/pay`,
  `POST /api/orders/:id/complete`, `POST /api/orders/:id/cancel`;
- `GET /api/seller/orders`, `POST /api/seller/orders/:id/ship`,
  `POST /api/seller/orders/:id/cancel`.

`PAYMENT_PROVIDER=fake` (в проде запрещён). Режимы:

- `PAYMENT_FAKE_MODE=auto` — оплата подтверждается сразу, заказ `PAID`;
- `PAYMENT_FAKE_MODE=manual` — заказ ждёт страницу подтверждения. `PAYMENT_FAKE_UI=sbp`
  ведёт на демо-экран СБП `/pay/sbp/:orderId`, `PAYMENT_FAKE_UI=dev` — на отладочную
  `/dev/pay/:orderId`. `confirmationUrl` строится из `WEB_PUBLIC_URL`, а в БД провайдер
  остаётся `fake`.

Таймер просрочки (`PAYMENT_TTL_MINUTES`, по умолчанию 30) отменяет неоплаченные заказы
и снимает резерв; в тестах `PAYMENT_EXPIRY_WORKER_ENABLED=false`. Номера заказов —
`HM-YYYY-NNNNNN`.

UI: `/checkout`, `/orders`, `/orders/:id`, `/seller/orders`, `/pay/sbp/:orderId` и
`/dev/pay/:orderId` (отладочный режим). Полный отчёт — `docs/dev_stages/stage6.md`.

## Рекомендации (этап 7)

`GET /api/recommendations` доступен только вошедшему: для анонима — `401`. В ответе
`{ items, degraded }`, до 12 товаров.

- сигналы пишутся в `search.UserInteraction`: `VIEW` — открытие карточки вошедшим
  не-владельцем, `CART` — добавление в корзину, `ORDER` — переход заказа в `PAID`;
- вкусовая выдача: окно 50 товаров за 30 дней, одна запись на товар, вес `ORDER=3`/`CART=2`/`VIEW=1`,
  среднее сохранённых векторов; просмотренное, лежащее в корзине и купленное исключено;
- холодный старт и недоступные векторы: популярное по `salesCount`/`publishedAt` и
  `degraded: true`; популярное читает `catalog.Product`, поэтому работает без AI;
- ошибка записи сигнала не ломает карточку, корзину или оплату;
- UI: блок «Для вас»/«Популярное» на главной. Для персональной выдачи нужны векторы:
  после `seed:demo` выполните `npm run embeddings:backfill` или дождитесь воркера.

Полный отчёт — `docs/dev_stages/stage7.md`.

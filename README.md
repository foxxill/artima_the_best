# artima — маркетплейс вещей с характером

Монорепозиторий на npm workspaces: витрина, кабинет бренда и админка для авторских,
мелкосерийных и handmade-товаров. Демо-стенд закрыт для показа партнёрам, разработка идёт по
программе продуктовой карты ([`docs/product/product-map-plan-v1.md`](docs/product/product-map-plan-v1.md));
актуальное состояние, выполненные этапы и следующий шаг — [`docs/STATUS.md`](docs/STATUS.md).
Реальной оплаты и production-режима по-прежнему нет — см. «Ограничения стенда»;
денежный контур вне текущей программы.

| Пакет | Что это |
|---|---|
| `apps/api` (`art-shop-backend`) | NestJS 12, Prisma 7, PostgreSQL 18 + pgvector, ESM |
| `apps/web` (`art-shop-web`) | Vite 8 + React 19 + TypeScript + Tailwind 4 |

## Требования

- Node.js `>=22.12 <25` (`npm 11+`), `.nvmrc` — `24`;
- Docker Compose: Postgres 18 + pgvector на порту `5433` (контейнер `art_shop_pg`) и MinIO
  на `9000/9001` (контейнер `art_shop_minio`) — MinIO нужен только для загрузки фото.

## Первый запуск

```powershell
docker compose up -d postgres minio       # инфраструктура

npm install
Copy-Item apps/api/.env.example apps/api/.env   # затем вписать секреты
Copy-Item apps/web/.env.example apps/web/.env.local   # если API не на 3000 — поправить порт

npm run api:build                         # prisma generate + tsc
npm run migrate:deploy
npm run seed:categories

npm run dev                               # API :3000 и Vite :5173 в одном терминале

npm run seed:demo                         # демо: 10 аккаунтов, 6 брендов, 58 товаров, подборки (нужен API)
npm run media:init                        # бакет, CORS и публичное чтение производных (если нужен S3)
```

API слушает `PORT` из `apps/api/.env` (по умолчанию `3000`). Если порт другой (в локальном
окружении — `3100`), укажите его же в `VITE_API_PROXY_TARGET` (`apps/web/.env.local`) и
`SMOKE_BASE_URL` для `seed:demo`/smoke-скриптов. Демо-аккаунты, роли и пароль — в
[`docs/DEMO.md`](docs/DEMO.md). Без ключей AI поиск работает в деградированном режиме (FTS);
без `S3_*` включается локальный диск (`MEDIA_STORAGE=auto`), а при недоступном локальном
хранилище загрузка фото отвечает `503 MEDIA_UNAVAILABLE`.

Секреты живут только в `apps/api/.env` (в git не попадает, шаблон — `apps/api/.env.example`).

## Команды (из корня)

| Команда | Что делает |
|---|---|
| `npm run dev` | API (watch) + Vite dev-сервер |
| `npm run api:dev` / `npm run web:dev` | только API / только фронтенд |
| `npm run api:build` / `npm run api:start` | сборка и запуск собранного API (не production) |
| `npm run web:build` | `tsc --noEmit` + `vite build` в `apps/web/dist` |
| `npm run check:all` | `api:check` (eslint → depcruise → tsc → unit → e2e) + `web:check` |
| `npm run check` | то же, что `api:check` (нужна БД на `5433`) |
| `npm run api:test` / `npm run web:test` | тесты только API / только web |
| `npm run lint` / `npm run typecheck` | статические проверки обоих приложений |
| `npm run prisma:generate` / `npm run prisma:validate` | клиент Prisma / проверка схемы |
| `npm run migrate:dev` / `npm run migrate:deploy` | миграции Prisma |
| `npm run seed:categories` / `npm run seed:demo` | справочник категорий / демо-данные (10 аккаунтов, 6 брендов, 58 товаров, 3 подборки, избранное и подписки покупателя) |
| `npm run media:init` | бакет S3, CORS для загрузки, публичное чтение производных |
| `npm run embeddings:backfill` / `npm run embeddings:status` | задачи пересчёта векторов / статус |
| `npm run search:rebuild` | одноразовый backfill `search.ProductSearchDoc` из `catalog` |
| `npm run smoke:stage1` / `npm run smoke:stage2` | ручные smoke-скрипты этапов 1–2 (не входят в `check`) |

E2E и интеграционные тесты используют отдельную БД `art_shop_test` (создаётся и мигрирует
в `globalSetup`, `TEST_DATABASE_URL` переопределяет адрес). Никогда не направляйте её на `art_shop`.

## Структура

```
apps/api/src/modules/<name>/   модули: domain → application → infrastructure → presentation
apps/api/src/shared/           kernel (конфиг, ошибки, деньги, веб), database (Prisma, UoW), storage (S3)
apps/api/prisma/               schema/*.prisma + migrations
apps/api/scripts/              сиды, backfill, rebuild, media:init, smoke (*.mjs)
apps/api/test/                 e2e, integration, support, env/global-setup
apps/web/src/                  api, app (роутинг), features, ui, lib, test
docs/                          документация (карта — docs/README.md)
```

## Документация

| Документ | О чём |
|---|---|
| [`docs/README.md`](docs/README.md) | карта всех документов и единственный авторитет по темам |
| [`docs/STATUS.md`](docs/STATUS.md) | текущее состояние: срез HEAD, цикл, этап, что работает, чего нет |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | как устроено сейчас: модули, границы, механики, воркеры |
| [`docs/API.md`](docs/API.md) | HTTP-контракт, ошибки, идемпотентность |
| [`docs/DATA-MODEL.md`](docs/DATA-MODEL.md) | схемы БД, инварианты, статусы |
| [`docs/DEMO.md`](docs/DEMO.md) | runbook и приёмка демо-стенда |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | запуск, reverse proxy, воркеры, бэкапы |
| [`docs/TESTING.md`](docs/TESTING.md) | уровни тестов, тестовая БД, фейки |
| [`docs/SECURITY.md`](docs/SECURITY.md) | модель безопасности и известные ограничения |
| [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md) | типовые ошибки окружения |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | backlog после программы и условия возврата отложенного |
| [`docs/product/PRODUCT_MAP.md`](docs/product/PRODUCT_MAP.md) | продуктовая карта: что должно быть |
| [`docs/product/product-map-plan-v1.md`](docs/product/product-map-plan-v1.md) | активный план программы (циклы 0–15) |
| [`docs/decisions/`](docs/decisions/0001-search-and-recommendations.md) | принятые архитектурные решения (ADR) |
| [`docs/history/`](docs/history/README.md) | история: отчёты этапов, планы закрытых циклов, аудиты |
| [`docs/DOCUMENTATION_AUDIT.md`](docs/DOCUMENTATION_AUDIT.md) | ревизия документации и AI-правил |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | правила кода, миграций, проверок и коммитов |

Правила для AI-агента Cline: `.clinerules/` и `.cline/skills/artima-development/SKILL.md`.

## Что уже работает

- витрина: 6 категорий, коллекции-теги, поиск (AI или FTS), «похожие», рекомендации;
- бренды: заявка на допуск → решение модератора (`CHANGES_REQUESTED` → повтор → `APPROVED`),
  кабинет бренда (медиа, категория, заказы), публикация товаров, скрытие товаров модератором
  с причиной;
- заказы: корзина, checkout по брендам, две оплаты подряд, отправка и получение;
- редакция: ручные подборки ARTIMA SELECTS (`/selects`) и админка `/admin`;
- покупатель: кабинет `/account` — избранное (`/account/favorites`), любимые бренды
  (`/account/brands`), свои отзывы (`/account/reviews`), отзыв после получения заказа;
  модератор может скрыть отзыв;
- админка команды: бренды, товары, отзывы (скрытые и возврат), покупатели (поиск, карточка,
  блокировка), заказы (поиск по номеру, карточка — только чтение), категории (дерево, перенос,
  порядок), подборки, роли `ADMIN`/`MODERATOR`/`EDITOR`;
- харденинг стенда: security headers API, CSP/HSTS на reverse proxy, канон оплаты
  `manual` + `sbp`, Nginx с `auth_basic`/allowlist (`docs/DEPLOYMENT.md` §5);
- программа: feature-флаги, системный баннер, окна обслуживания (`503 MAINTENANCE_ACTIVE`,
  `/maintenance`), статус `GET /api/system/status`, транзакционные письма через outbox
  (`MAIL_TRANSPORT=file`, `.mail/*.eml`);
- кабинет покупателя: адресная книга (`/account/addresses`), персональные подборки
  (`/account/collections`), лента уведомлений и настройки (`/account/notifications`);
- бренд: массовые операции, копирование и отложенная публикация товаров, ответы на отзывы
  (`/seller/reviews`);
- каталог: словарь характеристик (`/admin/taxonomy`: 24 определения, 89 опций), фильтры
  `attr[...]`, витринные поля категорий, режимы наличия и сроки изготовления.

## Ограничения стенда

- **Только development/demo.** `NODE_ENV=production` намеренно не стартует: `PAYMENT_PROVIDER=fake`
  запрещён в проде (`docs/ROADMAP.md`).
- **Оплата — заглушка.** `PAYMENT_PROVIDER=fake`: `PAYMENT_FAKE_MODE=auto` подтверждает сразу,
  `manual` ждёт демо-экран (`/pay/sbp/:id` при `PAYMENT_FAKE_UI=sbp` или `/dev/pay/:id` при `dev`).
  В БД провайдер всегда `fake`. Канон стенда — `manual` + `sbp`; `auto` — только тесты/CI
  (`docs/DEPLOYMENT.md` §3).
- **Вход — email + пароль** (argon2id): access-JWT в `httpOnly` cookie `access_token` (15 минут),
  refresh-сессия в `httpOnly` cookie `refresh_token` (30 дней, ротация и отзыв семейства),
  CSRF double-submit (`csrf_token` + `x-csrf-token`), rate limit в памяти процесса.
  API отдаёт базовые security headers; CSP и HSTS — на reverse proxy (`docs/DEPLOYMENT.md` §5).
  Сброса пароля и подтверждения email нет.
- **Cookie требует одного origin.** Фронтенд ходит на `/api` через прокси Vite
  (`VITE_API_PROXY_TARGET`, по умолчанию `http://localhost:3000`); в проде фронт и API должны
  жить на одном сайте за reverse proxy.
- **Поиск без AI деградирует** в FTS (`degraded: true`), «похожие» работают по сохранённым
  векторам, рекомендации — популярное.
- **Нет браузерных e2e-тестов** (Playwright не подключён): ручной прогон и проверка 375 px —
  по чек-листу [`docs/DEMO.md`](docs/DEMO.md).

## Правила

Коротко: ESM с `.js` в относительных импортах, деньги — целые копейки (`*Minor`),
репозитории — `abstract class` в `domain`, Prisma — только в `infrastructure`,
`domain/` не зависит от Nest/Prisma, публичный API модуля — только через `index.ts`.
Полностью — [`CONTRIBUTING.md`](CONTRIBUTING.md); архитектурные правила проверяет
`dependency-cruiser`.


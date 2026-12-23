# artima — маркетплейс вещей с характером (MVP)

Монорепозиторий на npm workspaces: витрина и кабинет мастера для авторских, мелкосерийных
и handmade-товаров. Сейчас это демо-стенд (Gate 0): реальной оплаты, refresh-сессий и
production-режима ещё нет — см. «Ограничения стенда».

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

npm run api:build                         # prisma generate + tsc
npm run migrate:deploy
npm run seed:categories

npm run dev                               # API :3000 и Vite :5173 в одном терминале

npm run seed:demo                         # демо: покупатель, 6 мастерских, 58 товаров (нужен запущенный API)
npm run media:init                        # бакет, CORS и публичное чтение производных
```

Демо-аккаунты и пароль — в [`docs/DEMO.md`](docs/DEMO.md). Без ключей AI поиск работает
в деградированном режиме (FTS), без `S3_*` API стартует, но загрузка фото отвечает
`503 MEDIA_UNAVAILABLE`.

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
| `npm run seed:categories` / `npm run seed:demo` | справочник категорий / демо-данные |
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
| [`docs/README.md`](docs/README.md) | карта всех документов и источник истины по темам |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | как устроено сейчас: модули, границы, механики, воркеры |
| [`docs/API.md`](docs/API.md) | HTTP-контракт, ошибки, идемпотентность |
| [`docs/DATA-MODEL.md`](docs/DATA-MODEL.md) | схемы БД, инварианты, статусы |
| [`docs/DEMO.md`](docs/DEMO.md) | сценарий демо на 10–15 минут |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | запуск, reverse proxy, воркеры, бэкапы |
| [`docs/TESTING.md`](docs/TESTING.md) | уровни тестов, тестовая БД, фейки |
| [`docs/SECURITY.md`](docs/SECURITY.md) | модель безопасности и известные ограничения |
| [`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md) | типовые ошибки окружения |
| [`docs/ROADMAP.md`](docs/ROADMAP.md) | что сделано и приоритеты после MVP |
| [`docs/history/`](docs/history/README.md) | отчёты этапов 0–12, аудит и обзор архитектуры (снимки) |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | правила кода, миграций, проверок и коммитов |

## Ограничения стенда (Gate 0)

- **Только development/demo.** `NODE_ENV=production` намеренно не стартует: fake-платежи и
  отсутствие refresh/CSRF/rate-limit запрещены в проде (`docs/ROADMAP.md`).
- **Оплата — заглушка.** `PAYMENT_PROVIDER=fake`: `PAYMENT_FAKE_MODE=auto` подтверждает сразу,
  `manual` ждёт демо-экран (`/pay/sbp/:id` при `PAYMENT_FAKE_UI=sbp` или `/dev/pay/:id` при `dev`).
  В БД провайдер всегда `fake`.
- **Вход — email + пароль** (argon2id), JWT в `httpOnly` cookie `access_token` (7 дней).
  Refresh/CSRF/rate-limit появятся в Gate 2.
- **Cookie требует одного origin.** Фронтенд ходит на `/api` через прокси Vite
  (`VITE_API_PROXY_TARGET`, по умолчанию `http://localhost:3000`); в проде фронт и API должны
  жить на одном сайте за reverse proxy.
- **Поиск без AI деградирует** в FTS (`degraded: true`), «похожие» работают по сохранённым
  векторам, рекомендации — популярное.

## Правила

Коротко: ESM с `.js` в относительных импортах, деньги — целые копейки (`*Minor`),
репозитории — `abstract class` в `domain`, Prisma — только в `infrastructure`,
`domain/` не зависит от Nest/Prisma, публичный API модуля — только через `index.ts`.
Полностью — [`CONTRIBUTING.md`](CONTRIBUTING.md); архитектурные правила проверяет
`dependency-cruiser`.


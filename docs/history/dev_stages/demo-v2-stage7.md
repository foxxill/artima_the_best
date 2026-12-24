# «Демо v2» · Этап 7 — Харденинг закрытого стенда и приёмка

**Статус:** закрыт по коду и автоматике; ручная приёмка `docs/DEMO.md` §4.8–§4.11 — за
владельцем. **Дата:** 2026-12-24. **Основа:** [`docs/product/demo-v2-plan.md`](../../product/demo-v2-plan.md),
раздел «Этап 7. Харденинг закрытого стенда и приёмка».

## Что сделано

1. **Security headers API без новых зависимостей.** Новый
   `shared/kernel/web/security-headers.middleware.ts` (`SECURITY_HEADERS` +
   `securityHeadersMiddleware`) выставляет на все ответы, включая ошибки:
   `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
   `Referrer-Policy: strict-origin-when-cross-origin`,
   `Permissions-Policy: camera=(), microphone=(), geolocation=()`. Подключён в `setupApp` до
   `requestId`/cookie-parser/гардов. Дополнительно отключён `X-Powered-By: Express`
   (`x-powered-by` в Express) — утечка стека убрана.
2. **Тесты security headers.** Unit `security-headers.middleware.spec.ts` (1 тест:
   точный набор заголовков и вызов `next`); e2e `test/e2e/security-headers.e2e-spec.ts` (2 теста:
   `GET /api/health` 200 и неизвестный маршрут 404 — все четыре заголовка на месте,
   `X-Powered-By` отсутствует).
3. **Канон оплаты стенда.** Проверено: `apps/api/.env.example` и локальный `apps/api/.env`
   уже соответствуют канону (`PAYMENT_PROVIDER=fake`, `PAYMENT_FAKE_MODE=manual`,
   `PAYMENT_FAKE_UI=sbp`); CI и e2e остаются на `auto`. Изменений в env не потребовалось.
   Канон зафиксирован в `docs/DEPLOYMENT.md` §3, `docs/DEMO.md` §1, `README.md`.
4. **Reverse proxy и закрытый доступ.** `docs/DEPLOYMENT.md` §5 переписан: полный пример
   Nginx с `server_tokens off`, `client_max_body_size 12m`, `auth_basic`/allowlist на весь
   `server`, CSP и HSTS на уровне `server`, четырьмя базовыми заголовками, проксированием
   `/api/` (`X-Request-Id`, `X-Forwarded-Proto`, `X-Forwarded-For`) и пояснениями про
   наследование `add_header`, `style-src 'unsafe-inline'`, `img-src https:` для S3/CDN,
   недоступность `/api/health` снаружи и HSTS только по HTTPS.
5. **Документация.** `docs/SECURITY.md`: фактические заголовки в «Что уже сделано», строка
   «Нет security headers» заменена на остаточное ограничение «CSP/HSTS только на прокси»;
   `docs/ARCHITECTURE.md` §10: headers описаны как реализованные, цикл «Демо v2» закрыт;
   `docs/ROADMAP.md`: цикл закрыт, P0-пункт 5 уточнён (headers сделаны, остаётся
   распределённый rate limit); заголовки/статусы `README.md`, `docs/DEMO.md`,
   `docs/DATA-MODEL.md`, `docs/DEPLOYMENT.md` приведены к «Демо v2»; `docs/DEMO.md` §4.11
   остаётся чек-листом ручной приёмки.
6. **Smoke-скрипты актуализированы под Gate 2.** `scripts/smoke-stage1.mjs` и
   `scripts/smoke-stage2.mjs` падали с `403 CSRF_TOKEN_INVALID`: они не поддерживали
   double-submit CSRF. Добавлены cookie-jar (все `Set-Cookie`, включая `csrf_token`) и
   заголовок `x-csrf-token` на изменяющих методах; проверка cookie в stage1 переведена на
   `cookies.has('access_token')`. В `smoke-stage2.mjs` cleanup теперь удаляет
   `search.EmbeddingJob`, `search.ProductEmbedding` и `search.ProductSearchDoc` своего товара
   (у них нет FK на `catalog.Product`) — после прогонов `embeddings:status` остаётся `58/58`.
7. **Отчёт и статусы.** Этот файл, строка в `docs/history/dev_stages/README.md`, статусы
   этапа 7 в `docs/product/demo-v2-plan.md` (шапка и журнал).

## Файлы

Созданы:
- `apps/api/src/shared/kernel/web/security-headers.middleware.ts`,
  `security-headers.middleware.spec.ts`
- `apps/api/test/e2e/security-headers.e2e-spec.ts`
- `docs/history/dev_stages/demo-v2-stage7.md` (этот отчёт)

Изменены (API):
- `apps/api/src/shared/kernel/web/setup-app.ts`
- `apps/api/scripts/smoke-stage1.mjs`, `apps/api/scripts/smoke-stage2.mjs`

Документация: `README.md`, `docs/DEPLOYMENT.md`, `docs/SECURITY.md`,
`docs/ARCHITECTURE.md`, `docs/ROADMAP.md`, `docs/DEMO.md`, `docs/DATA-MODEL.md`,
`docs/product/demo-v2-plan.md`, `docs/history/dev_stages/README.md`.

## Решения

- **Без helmet и новых зависимостей.** Заголовки ставит свой middleware; для Express-совместимости
  он принимает узкий тип `{ setHeader(name, value) }` (как `request-id.middleware.ts`), поэтому
  unit-тест не требует мока всего `Response`.
- **`X-Powered-By` отключён** сверх списка плана: Express по умолчанию отдаёт
  `X-Powered-By: Express`; в `setupApp` вызывается `disable('x-powered-by')`, e2e проверяет
  отсутствие заголовка на 200 и 404.
- **CSP и HSTS только на прокси.** API не знает внешний домен и S3/CDN; CSP/HSTS — в Nginx
  (`docs/DEPLOYMENT.md` §5), API отдаёт четыре базовых заголовка. CSP-пример консервативный:
  `style-src 'self' 'unsafe-inline'` (inline-стили React), `img-src ... https:` (S3/CDN).
- **Канон оплаты не потребовал правок env:** `.env.example` и локальный `apps/api/.env` уже
  `fake` + `manual` + `sbp`; e2e/CI — `auto`. Локальный `.env` (не в git) не менялся.
- **`auth_basic` закрывает весь `server`, включая `/api/health`** — это соответствует приёмке
  «health доступен только изнутри allowlist»; в пояснениях описано, как проверять health
  изнутри/через allowlist.
- **Smoke-скрипты починены по месту:** они устарели после Gate 2 (не слали `x-csrf-token`).
  Добавлен cookie-jar и CSRF-заголовок; `smoke-stage2.mjs` дополнительно чистит
  `search.EmbeddingJob`/`ProductEmbedding`/`ProductSearchDoc` своего товара (без FK на
  `catalog.Product`). Найденный после первого прогона собственный артефакт (1 документ, 1
  вектор, 1 задача) удалён из dev-БД, счётчики вернулись к `58/58/58`.
- **Живые проверки — на отдельном порту 3101** из свежей сборки `dist/main.js`, чтобы не
  останавливать уже запущенный на 3100 старый процесс; после проверок временный процесс
  остановлен, порт освобождён.
- **Заголовки «Демо v1» в нормативных доках** (`README.md`, `docs/DEPLOYMENT.md`,
  `docs/DEMO.md`, `docs/DATA-MODEL.md`) приведены к «Демо v2», так как цикл закрыт.
- Миграции и публичные API-контракты не менялись.

## Проверки

| Команда / проверка | Результат |
|---|---|
| `npm run check:all` | **exit 0**: API — eslint, depcruise 352 модуля / 962 зависимости (нарушений нет), typecheck, unit **54 файла / 364 теста**, e2e+integration **28 файлов / 178 тестов**; web — eslint, tsc, vitest **42 файла / 163 теста** |
| `npm run api:build`, `npm run web:build` | exit 0 (предупреждение Vite о чанке >500 kB — существующее) |
| `npm run prisma:validate`, `prisma migrate status` | схема валидна; 23 миграции, `Database schema is up to date!` |
| `npm run seed:categories` | 42 категории в справочнике |
| `npm run seed:demo` ×2 (`SMOKE_BASE_URL=http://localhost:3101`) | оба exit 0: 6 мастерских, 58 товаров, 3 подборки, 6 в избранном, 2 подписки; дублей нет |
| `npm run embeddings:status` | `docs: 58`, `vectors: 58`, `jobs: DONE 58` (dims 1024/1024) |
| `npm run smoke:stage1` (3101) | «Смоук этапа 1 пройден», 0 провалов |
| `npm run smoke:stage2` (3101) | «Смоук этапа 2 пройден», 0 провалов; после прогона снова `58/58/58` |
| Живые заголовки, 3101: `GET /api/health` 200 | `x-content-type-options: nosniff`, `x-frame-options: DENY`, `referrer-policy: strict-origin-when-cross-origin`, `permissions-policy: camera=(), microphone=(), geolocation=()`; `x-powered-by` отсутствует |
| Живые заголовки, 3101: `GET /api/__no_such_route__` 404 | те же четыре заголовка, `x-powered-by` отсутствует |
| Точечно до полного прогона | unit middleware 1/1; e2e security headers 2/2 |

## Ограничения и риски

- **Ручная браузерная приёмка не выполнялась** — `docs/DEMO.md` §4.8 (375 px, клавиатура) и
  §4.9–§4.11 (категории, покупатели, заказы) остаются за владельцем; Playwright в проекте нет.
- **Nginx-конфиг не проверялся в реальном Nginx**: нужны `nginx -t`, создание `.htpasswd`
  (или allowlist IP), проверка входа/закрытого доступа и консоли браузера на нарушения CSP
  (возможна тонкая настройка `img-src` под домен S3/CDN и `style-src`).
- **Запущенный на 3100 API — старая сборка** (процесс `dist/main.js`, поднят до этапа 7): у
  него ещё нет новых заголовков и `X-Powered-By` присутствует. Его не перезапускали, чтобы не
  прерывать вашу сессию; для живого стенда перезапустите `npm run api:start` / `npm run dev`.
- **CSP/HSTS без прокси отсутствуют**; API отдаёт только четыре базовых заголовка.
- Вне цикла остаются: распределённый rate limit, реальный платёж/вебхуки, письма и сброс
  пароля, pino, `AccountStatusEvent`/аудит доступа, выплаты/возвраты, Playwright, HNSW/RRF,
  ручные статусы заказов в админке.
- `seed:demo` дважды идемпотентно обновил dev-демо-данные; smoke-скрипты убрали за собой
  аккаунты, мастерские, товары и search-строки.

## Следующий шаг

1. Владельцу: пройти ручной чек-лист `docs/DEMO.md` §4.8–§4.11 на перезапущенном стенде
   (API 3100/3101 + web 5173) и при выкладке на закрытый сервер проверить Nginx по §5
   `docs/DEPLOYMENT.md`.
2. Закоммитить этапы 0–7 (отдельным коммитом или серией по этапам) — в рабочем дереве
   накоплены изменения всего цикла «Демо v2».
3. Следующий цикл — по `docs/ROADMAP.md`: реальный платёж и вебхуки, письма/сброс пароля,
   распределённый rate limit, Playwright, pino, аудит и выплаты/возвраты.
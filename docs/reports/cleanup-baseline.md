# Cleanup baseline и аудит artima (этапы 0–3 плана очистки)

> **Дата:** 24.12.2026 · **Исполнитель:** Cline · **Режим:** только аудит.
> Код, конфиги, существующие документы и данные не изменялись; единственный новый файл — этот отчёт.
> Ничего не перемещалось, не переименовывалось и не удалялось. Коммитов не было.
> Решения, требующие архитектора, собраны в §9; предлагаемые правки в §5.2 и §8 не применялись.

---

## 1. Baseline (этап 0)

### 1.1 Git

| Параметр | Значение |
|---|---|
| Ветка | `main` |
| HEAD | `331c13017c2925bafd2226d907442866da94ea3a` (`feat(web): make API proxy target configurable via env var`, 2026-12-24) |
| `git status` | не чисто только в одном месте: `?? docs/ARTIMA_CLINE_CLEANUP_PLAN.md` (новый, не в git); прочих изменений и staged-файлов нет |
| Предыдущие коммиты | `db1fbf1`, `930128c`, `6926480` (сообщения `#`), `0339cc3` (search-schema-isolation), `b0dd50e` (таксономия/seed) |
| Файлов в индексе | 398 (`.ts` — 259, `.tsx` — 42, `.md` — 37, `.sql` — 15, `.prisma` — 11, `.json` — 10, `.mjs` — 9, `.docx` — 2, `.png` — 1) |

### 1.2 Окружение

- Node `v22.16.0` (в `engines` — `>=22.12 <25`, `.nvmrc` — `24`), npm `11.4.1`.
- Docker: контейнер `art_shop_pg` запущен, порт `5433` → проверки с БД выполнимы.
- `MinIO`-контейнер не запущен (не требовался: тесты используют `InMemoryObjectStorage`).

### 1.3 Игнорируемые локальные артефакты (в git не попадают, подтверждено `git check-ignore`)

- `.env` (`apps/api/.env`), `.env.*` (`apps/web/.env.local`), `*.log` (`api-demo.log`, `api-demo.err.log`, `api-dev.log`, `api-dev.err.log`, `web-dev.log`, `web-dev.err.log`), `dist/` (`apps/api/dist`, `apps/web/dist`), `*.tsbuildinfo`, `.cline/` (локальные skills), `apps/api/src/generated/` (Prisma Client).

Секретов и артефактов сборки в индексе нет: из `.env*`-файлов в репозитории только `apps/api/.env.example`.

### 1.4 Проверки до изменений (этап 0.6)

| Команда | Результат |
|---|---|
| `npm run prisma:validate` | схемы `apps/api/prisma/schema` валидны (`prisma` прочитал `prisma.config.ts`) |
| `npm run lint` | зелёный (api + web) |
| `npm run typecheck` | зелёный (api: `tsc --noEmit` + `tsc -p tsconfig.test.json`; web: оба tsconfig) |
| `npm run depcruise -w art-shop-backend` | `no dependency violations found (262 modules, 652 dependencies cruised)` |
| `npm run test:unit -w art-shop-backend` | 38 файлов, **206 тестов** — passed |
| `npm run test:e2e -w art-shop-backend` | 12 файлов, **95 тестов** — passed (`globalSetup` создал/смигрировал `art_shop_test`; dev-БД не затрагивалась) |
| `npm run web:check` | 13 файлов, **38 тестов** — passed |
| `npm run api:build` | `prisma generate` + `tsc -p tsconfig.build.json` — зелёный |
| `npm run web:build` | собран; предупреждение Vite: чанк 522.04 kB > 500 kB (не ошибка) |
| Проверка относительных ссылок в `.md` (одноразовый скрипт, 38 файлов) | проверено 17 ссылок, битых — 0 |

Числа тестов совпали с `docs/TESTING.md` (206 / 95 / 38) и с отчётами этапа 12 (`depcruise` 262/652).

### 1.5 Карта репозитория

```text
art_shop/
├── apps/
│   ├── api/                 # NestJS 12, ESM, Prisma 7.10, Vitest; 11 модулей
│   │   ├── prisma/          # 11 schema/*.prisma, 15 миграций
│   │   ├── scripts/         # 9 .mjs: seed-*, embeddings-*, media-init, search-rebuild, smoke-stage1/2, spike-embeddings
│   │   ├── src/
│   │   │   ├── modules/     # cart, catalog, health, identity, media, orders, payments, platform, search, shops, users
│   │   │   ├── shared/      # database, kernel, storage
│   │   │   └── generated/   # Prisma Client (в .gitignore)
│   │   └── test/            # env.ts, global-setup.ts, setup.ts, e2e/ (8), integration/ (4), support/ (3)
│   └── web/                 # React 19, Vite 8, Tailwind 4, TanStack Query 5
│       └── src/             # api/, app/, features/ (11), lib/, ui/, test/, styles.css
├── docs/                    # 35 .md (34 в git + план очистки), 2 .docx, 1 .png
│   ├── dev_stages/          # README-индекс + 18 отчётов (stage0…stage13, включая 2.1/2.2/2.3/4.1 и stage8-)
│   ├── ideas/               # concept.md, category.md, rec-search_modul.md
│   ├── reports/             # 01-project-audit.md, 02-architecture-overview.md
│   └── analis/              # analis_hand-made-maketplace.docx, ux-ui_example/warm/{ux-ui_analis.docx, f3618ae….png}
├── .github/workflows/ci.yml # CI: один job `api`
├── .cline/skills/           # локальные skills (в .gitignore)
├── CONTRIBUTING.md, README.md, apps/web/README.md
├── docker-compose.yml       # postgres pgvector:pg18 + quay.io/minio/minio
├── package.json / package-lock.json / .nvmrc / .gitignore
```

---

## 2. Реестр документации (этап 1)

### 2.1 Сводная таблица

Колонки: **Назначение**, **Статус** (актуальный / исторический / черновик / дубликат-кандидат), **Источник истины** для темы, **Связи** (кто ссылается и на что ссылается), **Решение**, **Обоснование**.

| Path | Назначение | Статус | Источник истины | Связи | Решение | Обоснование |
|---|---|---|---|---|---|---|
| `docs/ARTIMA_CLINE_CLEANUP_PLAN.md` | план очистки репозитория для Cline | рабочий документ задачи (не в git) | — | ссылок из репозитория нет | оставить; перенос/индексация — решение архитектора | описывает процесс, а не продукт; в README не индексируется |
| `docs/API.md` | контракт HTTP API (Gate 0): ошибки, auth, каталог, поиск, мастерская, товары продавца, checkout/заказы, медиа, корзина, коды ошибок | актуальный | он сам | ссылаются README, CONTRIBUTING, `apps/web/README.md`, stage10, отчёты; ссылается на `ARCHITECTURE-MVP.md` | оставить | сверен с кодом: `POST /api/auth/{register,login,logout}`, `GET /api/auth/me`, `DELETE /api/media/:id`, `POST /api/seller/products/:id/{publish,unpublish,archive,restore}`, `PATCH …/visibility`, `GET /api/categories` — есть и в документе (API.md:46,143,173–177), и в контроллерах |
| `docs/ARCHITECTURE-0.0.md` | целевая архитектура, baseline 3.0 | нормативный для будущего, **не описывает текущее состояние** | он сам (цель) | ссылаются README, `ARCHITECTURE-MVP.md`, stage9, `ideas/rec-search_modul.md` | оставить; добавить шапку «целевая архитектура; текущее состояние — README / `ARCHITECTURE-MVP.md`» | в шапке есть «Версия 3.0 · baseline для этапа 0», но нет явной отсылки «что реализовано сейчас»; 192 KB текста легко принять за описание текущего кода |
| `docs/ARCHITECTURE-MVP.md` | MVP-срез baseline 3.0: объём, отличия, схема, векторы, заказы, конфиг, этапы, спайки, changelog | актуальный для объёма MVP; **§5 (вход), §10 (конфиг), §11 (DoD этапа 1), §13 — исторические** | `README.md` + `docs/API.md` + код для текущего состояния | на него ссылаются 19 файлов; сам ссылается на baseline и ROADMAP | оставить; точечно исправить §5/§10/§13 и уточнить шапку (§5.2) | в шапке уже есть предупреждение «описывает MVP до Gate 0», но внутри остались `dev-login`, `AUTH_MODE`, `AUTH_ACCESS_TTL`, `DEV_AUTH_FORBIDDEN_IN_PRODUCTION` (строки 35, 49, 136, 141, 147–150, 166, 1312, 1340–1342, 1365–1379, 1520) |
| `docs/DATA-MODEL.md` | карта 10 схем, инварианты, таксономия, статусы, «не реализовано» | актуальный, кроме строки 69 | `apps/api/prisma/schema/*.prisma` | ссылаются README, stage13, отчёты, ARCHITECTURE-MVP | оставить; правка 1 строки (§5.2) | описание схем совпадает со списком 10 файлов схем; устарело только «не имеют … эндпоинтов» |
| `docs/DEMO.md` | runbook демо-стенда на 10–15 минут | актуальный, кроме §2 «Ожидаемые цифры» | `README.md`, `apps/api/scripts/seed-demo.mjs` | ссылаются README, DEPLOYMENT, TROUBLESHOOTING, stage8-, `seed-demo.mjs` | оставить; правка блока цифр (§5.2) | §«Текущее состояние»: «58 товаров, 6 мастерских» (DEMO.md:13), а §2: «docs: 30 / vectors: 30 / DONE 30» (DEMO.md:96–98) — внутреннее противоречие и расхождение с seed (6 мастерских, 58 товаров) |
| `docs/DEPLOYMENT.md` | режимы, инфраструктура, переменные, выкладка, reverse proxy, медиа, воркеры, миграции, наблюдаемость, бэкапы | актуальный | он сам + `apps/api/.env.example` | ссылаются README, ARCHITECTURE-MVP, ROADMAP, stage8-, отчёты | оставить | выборочная сверка: `FAKE_PAYMENTS_FORBIDDEN_IN_PRODUCTION` (DEPLOYMENT.md:8) есть в `config/index.ts:142`; `LOG_LEVEL` зарезервирован (DEPLOYMENT.md:117) — совпадает с `config/index.ts:50`; воркеры и флаги описаны верно |
| `docs/ROADMAP.md` | что сделано в аудите, Gate 0, P0/P1/P2, условия возврата отложенного | актуальный по структуре; **два устаревших места** (строки 15–16, 55) | он сам | на него ссылаются 15 файлов (README, CONTRIBUTING, docs, комментарий в `config/index.ts`) | оставить; правки строк 15–17 и 55 (§5.2) | таксономия в строке 15 (`Одежда / Аксессуары / Дом / Коллекционное / Канцелярия`) противоречит README:93–100 и `seed-categories.mjs` (5 групп: `odezhda`, `dom`, `personalizaciya`, `povsednevnost`, `kollektsionnoe`); P2.2 «CI: Postgres pgvector service …» уже реализован в `ci.yml` |
| `docs/SECURITY.md` | модель безопасности Gate 0, ограничения, секреты, публичный демо-стенд | актуальный, кроме строки 30 | код (`identity`, `media`, `orders`) + он сам | ссылаются README, ARCHITECTURE-MVP, ROADMAP, stage9, отчёты | оставить; правка строки 30 (§5.2) | строка 30 «Медиа-сироты: нет удаления/TTL» устарела: этап 11 добавил `DELETE /api/media/:id` и `MediaCleanupWorker` (`apps/api/src/modules/media/application/media-cleanup.worker.ts`), это же отмечено в ROADMAP:46 и README:175–178; строка 31 про `LOG_LEVEL` верна (`config/index.ts:50`) |
| `docs/TESTING.md` | уровни, команды, тестовая БД, изоляция, чек-лист перед демо, ограничения | актуальный | он сам + код тестов | ссылаются README, CONTRIBUTING, stage13, отчёты | оставить | числа совпали с прогоном (206/95/38); `test/env.ts` подтверждает перечень env-флагов; `globalSetup` действительно создаёт и мигрирует БД и делает `TRUNCATE` |
| `docs/TROUBLESHOOTING.md` | типовые ошибки окружения и API | актуальный | он сам | ссылаются README, ARCHITECTURE-MVP, ROADMAP, stage8- | оставить; кандидат на дополнение про `VITE_API_PROXY_TARGET` | не описан env прокси-таргета (`apps/web/vite.config.ts:9`); `apps/web/.env.example` отсутствует (локальный `.env.local` игнорируется). Остальные разделы сверены с кодом (`AUTH_DEV_JWT_SECRET` читается в `config/index.ts:30`) |
| `docs/dev_stages/README.md` | индекс отчётов этапов | актуальный, неполный | он сам | ссылаются README (через диапазон), отчёты | обновить после решения по stage13 и stage8- | в таблице этапы 0–12; `stage13.md` отсутствует, `stage8-.md` указан с нестандартным именем |
| `docs/dev_stages/stage0.md`, `stage1.md`, `stage2.md`, `stage2.1_web.md`, `stage2.2.md`, `stage2.3.md`, `stage3.md`, `stage4.md`, `stage4.1.md`, `stage5.md`, `stage6.md`, `stage7.md` (12 файлов) | исторические отчёты этапов | исторический («закрыт») | — | индекс; stage0/stage4/stage7 упоминаются в ARCHITECTURE-MVP и ideas | оставить | баннеры «Исторический отчёт» есть у `stage1.md:1` и `stage2.1_web.md:1`; остальные датированы и помечены «закрыт» в индексе |
| `docs/dev_stages/stage8-.md` | «Демо поднято и проверено» (снимок до Gate 0) | исторический, имя нестандартное | `docs/DEMO.md` (актуальный runbook) | единственная ссылка — `docs/dev_stages/README.md:17` | переименовать в `stage8.md` и обновить строку индекса (после подтверждения) | имя `stage8-` выбивается из ряда; конфликта нет (`stage8.md` отсутствует); в самом файле уже есть предупреждение об историчности (строки 3–4) |
| `docs/dev_stages/stage9.md` | Gate 0: парольный вход, СБП-заглушка, переименование JWT-переменных | исторический отчёт закрытого этапа; описывает актуальный вход | `README.md`, `docs/API.md` | индекс; ссылаются ARCHITECTURE-MVP, stage1, stage2.1_web, stage8-, SECURITY, ROADMAP | оставить | содержит актуальные факты Gate 0 (argon2id, `JWT_ACCESS_*`, fallback) |
| `docs/dev_stages/stage10.md` | витрина artima: таксономия, коллекции, сортировка, seed | исторический отчёт закрытого этапа | `README.md` | индекс, ROADMAP:17, API.md | оставить | актуальных противоречий при выборочной сверке не выявлено |
| `docs/dev_stages/stage11.md` | границы модулей, жизненный цикл товара, медиа, maintenance | исторический отчёт закрытого этапа | `CONTRIBUTING.md` п.7 | индекс, ROADMAP P1 | оставить | подтверждается `MediaUsage`, `media-cleanup.worker.ts`, seller-эндпоинтами |
| `docs/dev_stages/stage12.md` | этап 12 — `search` self-contained (11A): цель, 5 блоков работ, проверки, ограничения и следующий шаг (12B) | актуальный отчёт о закрытом этапе | `CONTRIBUTING.md` п.7, README:221–224 | индекс; ссылается `stage13.md` | оставить как канонический отчёт этапа; после решения по stage13 — см. §3 | структурирован по шаблону отчётов (цель → что сделано → проверки → ограничения) |
| `docs/dev_stages/stage13.md` | тот же объём работ (12A/11A), написан как отчёт исполнителя «Готово: …» | **дубликат-кандидат / альтернативная редакция stage12** | — | ссылается только на `stage12.md`; в индекс не входит | не удалять до решения архитектора; варианты в §3 | описывает ту же работу другими словами, но содержит уникальные детали (см. §3) |
| `docs/ideas/rec-search_modul.md` | Discovery-решение по поиску и рекомендациям (обоснование MVP-упрощения) | исторический (принято 25.11.2026) | — | ссылается на ARCHITECTURE-MVP/0.0, stage4, stage7; на него ссылается `stage7.md` | оставить | оформлен (статус, дата, связанные документы); сохраняет историю решения |
| `docs/ideas/concept.md` | черновик продуктовой концепции artima (аудитория, позиционирование, тон) | черновик | — | входящих и исходящих ссылок нет | оставить как есть или добавить шапку «черновик/дата» и строку в индексе (вопрос §9) | нет H1, статуса и даты; добавлен последним коммитом `331c130`; по содержанию — исходник витрины artima (этап 10) |
| `docs/ideas/category.md` | черновик таксономии/ассортимента по 5 верхним группам | черновик | README:96–100 (реализованная таксономия) | ссылок нет | оставить; см. вопрос в §9 | нет H1, статуса и даты; содержание совпадает с 5 группами `seed-categories.mjs` |
| `docs/reports/01-project-audit.md` | полный аудит проекта (отчёт №1): эндпоинты, состояние стенда, P0/P1, техдолг, рассинхрон доков, чек-лист демо | исторический снимок (HEAD `6926480`, 30.11.2026) | — | ссылается на `02-architecture-overview.md`; сам ссылается на docs/dev_stages и др. | оставить; добавить в шапку «исторический снимок, часть пунктов закрыта этапами 11–12» | часть рекомендаций выполнена (stage11/12), а часть актуальна до сих пор (например, `README.md:22` и отсутствие stage13 в индексе — строки 732–733) — её и подхватил план очистки |
| `docs/reports/02-architecture-overview.md` | обзор строения проекта (отчёт №2): стек, карта, слои, модули, модель данных, API, механики, web, эксплуатация, техдолг, глоссарий | снимок кода на HEAD `930128c` (2026-12-01), приложение не запускалось | для «как устроен код» — он сам (самый полный), но с оговоркой о снимке | на него ссылается README:23–24 | оставить; уточнить шапку как «снимок на коммит» и поправить строку 174 дерева (`dev_stages 0–13 + README-индекс` — фактически индекс 0–12) | выборочно сверен: эндпоинты, список воркеров и `*_WORKER_ENABLED`, тест-БД, `search-schema-isolation.spec.ts` — совпадают с кодом |
| `apps/web/README.md` | описание web-среза: дизайн-система, команды, структура, маршруты, контракт с API, чего нет, тесты | актуальный | он сам + `docs/API.md` | ссылается на `docs/API.md` и `docs/TESTING.md`; ссылок из docs на него нет | оставить | маршруты сверены с `apps/web/src/app/App.tsx` (14 пользовательских маршрутов + `*` → `NotFoundPage`; все 14 есть в таблице README); состав `src/ui` (`Badge`, `Chip`, `Logo`, `PageState`, включая экспорт `ProductGridLoading`) подтверждён |
| `CONTRIBUTING.md` | правила кода, границ, миграций, проверок, тестов, коммитов, ревью | актуальный | он сам | на него ссылаются README, ARCHITECTURE-MVP, отчёты; сам ссылается на `search-schema-isolation.spec.ts` | оставить; сверить перечень проверок с CI (§6) | правила соответствуют depcruise-правилам и коду; перечень «Проверки перед коммитом» (строки 39–47) включает `api:build`, которого нет в CI |
| `README.md` | входная документация: пакеты, документация, требования, первый запуск, витрина, команды, auth, медиа, векторы, поиск, корзина, заказы, рекомендации | актуальный, но с устаревшими местами и неполным списком документации | он сам | от него идут ссылки почти на все доки | оставить; правки строк 22, 37–40 и списка документации (§5.2) | см. §5.2 |
| `docs/analis/analis_hand-made-maketplace.docx` (36 KB) | продуктово-рыночный анализ (Word) | продуктовый материал вне технической иерархии | — | упомянут только в дереве `02-architecture-overview.md:174` | оставить; вопрос про переименование `analis` → `analysis` и README — §9 | не мусор и не дубликат технических доков; содержимое grep-ом не проверяется |
| `docs/analis/ux-ui_example/warm/ux-ui_analis.docx` (28 KB) | UX/UI-концепция (Word) | продуктовый материал | — | там же | оставить | — |
| `docs/analis/ux-ui_example/warm/f3618ae18bde4d519f9ffb916eb8a4f1.png` (3.97 MB) | крупный визуальный референс к UX/UI | продуктовый референс | — | там же | оставить | бинарный файл; не удалять и не конвертировать без отдельного решения |

### 2.2 Наблюдения по ссылкам

- Относительных Markdown-ссылок мало: 17 на 38 файлов; основная масса перекрёстных ссылок — **инлайн-код в бэктиках** (`docs/API.md`, `stage9.md` и т. п.). При переименованиях и перемещениях проверять нужно и бэктик-пути, а не только Markdown-ссылки.
- Входящих ссылок на `docs/analis/*`, `docs/ideas/concept.md` и `docs/ideas/category.md` из документации нет (есть только упоминание каталога в дереве отчёта №2).
- `docs/ARTIMA_CLINE_CLEANUP_PLAN.md` и этот отчёт не входят в git и нигде не индексируются.

---

## 3. Сравнение `stage12.md` и `stage13.md` (DOC-02, DOC-03)

Оба файла описывают одну и ту же работу — перенос `search` на собственные проекции (миграции `20261130052535_search_self_contained`, `20261130053646_search_category_title`, `SearchProjection.apply`, `SearchCategory`, `UserProductSignal`, `search-schema-isolation.spec.ts`, остаток долга 12B).

**Различия в оформлении и нумерации:**

| | `stage12.md` | `stage13.md` |
|---|---|---|
| Заголовок | `# Этап 12 — search self-contained (11A)` | `## Готово: search теперь self-contained (этап 12A / 11A)` — H1 отсутствует, документ начинается с H2 |
| Шапка | Статус «закрыт», дата 30.11.2026, основание | нет статуса, даты и основания |
| Структура | Цель → Что сделано (5 разделов) → Проверки → Ограничения и следующий шаг | Что изменено (6 разделов) → Проверки → Что сделать при выкатке → Остаток долга |
| Стиль | отчёт по этапу (шаблон остальных stageN) | отчёт исполнителя «Готово: …», похож на ответ агента |
| Нумерация | «12 (11A)» | «12A / 11A» |

**Уникальные сведения только в `stage13.md`** (в `stage12.md` их нет):

1. `SearchRepository` больше не содержит `refreshProjection` и cross-schema SQL.
2. `sourceVersion` растёт только при изменении документа; правка цены/остатка не инвалидирует уже идущую задачу эмбеддинга.
3. В `catalog` добавлены `toSearchSnapshot` и `ProductRepository.findByIds`.
4. `GET /api/categories` публикует `SearchCategory`.
5. `EmbeddingWorker` читает источник из `ProductSearchDoc`; неудачный эмбеддинг не скрывает read-model (документ уже записан, вектора нет).
6. Перечень обновлённых документов: `ARCHITECTURE-MVP.md`, `DATA-MODEL.md`, `README.md`, `CONTRIBUTING.md`, `ROADMAP.md`, `TESTING.md`, `docs/dev_stages/stage12.md`.
7. Полный список проверок, включая `build`, `prisma validate`, `prisma migrate status` и причину раздельного запуска (`api:check` упёрся в таймаут инструмента).
8. Порядок выкатки: `migrate:deploy` → `seed:categories` → `search:rebuild` → `embeddings:status`.

**Уникальные сведения только в `stage12.md`** (в `stage13.md` их нет):

1. `SearchProjection.apply(snapshot, { requestEmbedding })` сам считает документ и ставит `EmbeddingJob` в транзакции **только внутри `search`**.
2. `RecommendationService.replaceCartSignals` / `markOrdered`.
3. `orders` после commit вызывает `refreshSearch`, `recordInteractions('ORDER')`, `markOrdered`.
4. `cart` после add/update/remove/clear/checkout-remove обновляет `replaceCartSignals`.
5. `loadSource` читает `ProductSearchDoc`; `saveDocAndEmbedding` пишет только если `sourceVersion` не изменился; skip-токены сравнивают `ProductEmbedding.sourceHash`, а не документ.
6. `seed:categories` обновляет `SearchCategory`.
7. depcruise: `search` не импортирует `catalog`; удалены комментарии `MVP: cross-module read`.
8. Ограничения: изменение категорий вне `seed`/`search:rebuild` требует отдельного `applyCategories`; сбой `apply` после commit логируется, reconciliation-воркер — задел; web-UI lifecycle-кнопок не делался (API готов).
9. Backfill категорий в миграции назван одноразовым исключением.

**Вывод.** `stage12.md` — канонический структурированный отчёт этапа; `stage13.md` — альтернативная (агентская) редакция с несколькими уникальными техническими деталями. Простое удаление `stage13.md` потеряет пункты 1–8 из списка выше; простое добавление строки в индекс создаст два разных отчёта об одном этапе с разной нумерацией.

**Варианты для архитектора:**

- **A (минимальный риск).** Оставить оба файла; в `stage12.md` добавить недостающие уникальные детали из `stage13.md` (список выше), в конце — ссылку «альтернативная редакция: `stage13.md`»; в `stage13.md` в шапку добавить баннер «альтернативная редакция stage12, канонический отчёт — `stage12.md`» и H1; в индексе — одна строка этапа 12 со ссылкой на `stage12.md`.
- **B.** То же, плюс переименовать `stage13.md` в `stage12-alt.md` (или `stage12-agent-report.md`), чтобы имя не выглядело как следующий этап.
- **C.** Перенести уникальные детали в `stage12.md`, после чего `stage13.md` удалить (по явному согласованию: удаление исторического отчёта — решение архитектора, не Cline).

---

## 4. Предлагаемые статусы архитектурных документов (DOC-05)

| Документ | Предлагаемый статус | Что добавить/исправить в шапке |
|---|---|---|
| `docs/ARCHITECTURE-0.0.md` | **Целевая архитектура (baseline 3.0)**; нормативна для будущего, не описывает текущее состояние | к строке «Версия 3.0 · Статус: baseline для этапа 0» добавить: «что реализовано сейчас — `README.md`, `docs/ARCHITECTURE-MVP.md`, `docs/reports/02-architecture-overview.md`» |
| `docs/ARCHITECTURE-MVP.md` | **MVP-срез и история решений**; актуален для объёма и ограничений, §5/§10/§13 — исторические | расширить существующее предупреждение: перечислить устаревшие разделы и указать актуальный контракт — `docs/API.md`, `README.md` |
| `docs/reports/02-architecture-overview.md` | **Снимок строения кода на commit `930128c`** (2026-12-01), самый полный обзор структуры | в шапке уже есть «Состояние кода: … коммит `930128c`»; добавить «снимок, а не живой контракт» и поправить строку 174 |
| `docs/reports/01-project-audit.md` | **Исторический аудит-снимок** (HEAD `6926480`, 30.11.2026) | добавить: «часть пунктов закрыта этапами 11–12; актуальный список долгов — `docs/ROADMAP.md`» |
| `docs/ROADMAP.md` | **Актуальный список долгов и планов** | исправить устаревшие строки 15–17 и 55 (§5.2) |
| `docs/dev_stages/README.md` | **Индекс отчётов этапов** | после решения по `stage13` и `stage8-` — обновить таблицу |

---

## 5. Сверка документации с реализацией (этап 2)

### 5.1 Что подтверждено кодом

| Зона | Подтверждение |
|---|---|
| Auth | `apps/api/src/modules/identity/presentation/auth.controller.ts`: `@Post('register')`, `@Post('login')`, `@Post('logout')`, `@Get('me')`; `auth-cookie.ts`: `httpOnly: true`, `sameSite: 'lax'`, `secure: config.COOKIE_SECURE`, `maxAge: parseTtlMs(config.JWT_ACCESS_TTL)`. Refresh/CSRF/rate-limit отсутствуют (в `config/index.ts` только зарезервированные `JWT_REFRESH_*`) — как и написано в README:147–150, SECURITY.md, ROADMAP.md |
| Production-запрет | `config/index.ts:140–143`: `NODE_ENV=production` + `PAYMENT_PROVIDER=fake` → `FAKE_PAYMENTS_FORBIDDEN_IN_PRODUCTION`. `DEV_AUTH_FORBIDDEN_IN_PRODUCTION` в коде **отсутствует** (удалён в Gate 0) — см. §5.2 |
| Payments | `modules/payments/infrastructure/fake-payment.provider.ts`: режимы `PAYMENT_FAKE_MODE` (`auto`/`manual`), `confirmationUrl` из `PAYMENT_FAKE_UI` (`dev`/`sbp`) через хелпер; реального провайдера нет — совпадает с README:263–269 и API.md |
| Catalog / seller lifecycle | `SellerCatalogService`: `publishProduct`, `unpublishProduct`, `archiveProduct`, `restoreProduct`, `setProductVisibility`, `adjustStock`; контроллер публикует соответствующие маршруты — совпадает с API.md:173–177 и ROADMAP P1 |
| Media | `media.controller.ts`: `@Post('uploads')`, `@Post(':id/complete')`, `@Delete(':id')`; `MediaCleanupWorker` существует и включается только при `MEDIA_CLEANUP_WORKER_ENABLED` + `isMediaConfigured` — совпадает с README:158–178, но противоречит SECURITY.md:30 (§5.2) |
| Search | `apps/api/src/modules/search/search-schema-isolation.spec.ts` существует; depcruise 0 нарушений; own-проекции (`ProductSearchDoc`, `SearchCategory`, `UserProductSignal`) — по `DATA-MODEL.md` и stage12 |
| Jobs/workers | 5 воркеров: `EmbeddingWorker`, `MediaCleanupWorker`, `SearchMaintenanceWorker`, `OrderMaintenanceWorker`, `OrderExpiryWorker` (`PAYMENT_EXPIRY_WORKER_ENABLED`); все флаги `*_WORKER_ENABLED` объявлены в `config/index.ts` и совпадают с `.env.example`, CI и TESTING.md |
| Prisma | 11 schema-файлов (10 схем + `base.prisma`), 15 миграций, `prisma.config.ts` с `schema: 'prisma/schema'` — совпадает с DATA-MODEL.md и CONTRIBUTING.md |
| Web | `apps/web/src/app/App.tsx`: 14 пользовательских маршрутов + `*` (`NotFoundPage`); все совпадают с `apps/web/README.md` и README:275–276 |
| Seed | `seed-demo.mjs`: 6 мастерских, 58 товаров (посчитано по файлу) — совпадает с README:72, DEMO.md:13, ROADMAP:17; `seed-categories.mjs`: 5 верхних групп `odezhda, dom, personalizaciya, povsednevnost, kollektsionnoe` — совпадает с README:93–100 и DATA-MODEL.md:39–43 |
| Тесты | 206 unit / 95 e2e+integration / 38 web — совпало с прогоном (§1.4) |
| ENV в тестах | `test/env.ts` переопределяет `DATABASE_URL` на `TEST_DATABASE_URL ?? …/art_shop_test`, удаляет `AI_API_KEY`/`AI_BASE_URL`, ставит `EMBEDDING_WORKER_ENABLED=false`, `PAYMENT_FAKE_MODE=auto`, `PAYMENT_EXPIRY_WORKER_ENABLED=false`, `MEDIA_CLEANUP_WORKER_ENABLED=false`, `SEARCH_MAINTENANCE_WORKER_ENABLED=false`, `ORDER_MAINTENANCE_WORKER_ENABLED=false` — совпадает с TESTING.md:29–52 |

### 5.2 Найденные расхождения (не исправлялись)

| # | Документ и место | Что утверждает | Что в коде / факт | Предлагаемая правка |
|---|---|---|---|---|
| 1 | `README.md:37–40` | «`NODE_ENV=production` намеренно завершается ошибкой, пока не реализованы настоящий вход и платежи (`DEV_AUTH_FORBIDDEN_IN_PRODUCTION`, `FAKE_PAYMENTS_FORBIDDEN_IN_PRODUCTION`)» | В коде есть только `FAKE_PAYMENTS_FORBIDDEN_IN_PRODUCTION` (`apps/api/src/shared/kernel/config/index.ts:140–143`). `DEV_AUTH_FORBIDDEN_IN_PRODUCTION` удалён в Gate 0 (`stage9.md:25`, `ROADMAP.md:21–22`). Вход (пароль + argon2id) реализован | «…пока не реализованы реальные платежи и production-аутентификация (refresh/CSRF/rate-limit); `NODE_ENV=production` с `PAYMENT_PROVIDER=fake` завершается ошибкой `FAKE_PAYMENTS_FORBIDDEN_IN_PRODUCTION`» |
| 2 | `README.md:22` | «`docs/dev_stages/stage0.md` … `stage10.md` — отчёты по закрытым этапам» | В каталоге есть `stage11.md`, `stage12.md`, `stage13.md` (факт из плана DOC-01 подтверждён) | «`docs/dev_stages/README.md` — индекс отчётов этапов 0–13 (`stage0.md` … `stage13.md`)» |
| 3 | `README.md:10–25` (список документации) | перечислены не все разделы `docs/` | Нет ссылок на `docs/dev_stages/README.md`, `docs/reports/01-project-audit.md`, `docs/ideas/*`, `docs/analis/*`; описание `ARCHITECTURE-MVP.md` («объём MVP, схема данных, этапы 0–7 и их DoD») не упоминает, что документ исторический в §5/§10 | добавить недостающие пункты и уточнить описание `ARCHITECTURE-MVP.md` («объём MVP, решения, история; текущее состояние — README и `docs/API.md`»); по `ideas`/`analis` — после решения §9 |
| 4 | `README.md:27–28` | «Пути в документации указаны относительно `apps/api` (`src/`, `prisma/`, `test/`)» | Верно для `ARCHITECTURE-MVP.md` (14 относительных путей против 2 `apps/*`) и `ARCHITECTURE-0.0.md` (42 относительных), но новые документы (`TESTING.md`, `DEPLOYMENT.md`, `SECURITY.md`, `DATA-MODEL.md`, `stage11–13`, отчёты) используют пути от корня монорепозитория | уточнить: «в `ARCHITECTURE-MVP.md` и `ARCHITECTURE-0.0.md` пути относительно `apps/api`; в остальных документах — от корня репозитория» |
| 5 | `docs/dev_stages/README.md:5–21` | таблица этапов 0–12 | есть файл `stage13.md` | добавить строку по варианту §3; при переименовании `stage8-.md` — обновить строку 17 |
| 6 | `docs/dev_stages/stage8-.md` | имя файла | ссылка только в индексе (`docs/dev_stages/README.md:17`) | переименовать в `stage8.md` и обновить индекс (после подтверждения) |
| 7 | `docs/ARCHITECTURE-MVP.md:35, 49, 136, 141, 147–150, 166–168, 1312, 1340–1342, 1365–1379, 1425, 1520` | `AUTH_MODE=dev`, `POST /api/auth/dev-login`, `AUTH_ACCESS_TTL`, `AUTH_DEV_JWT_SECRET`, `DEV_AUTH_FORBIDDEN_IN_PRODUCTION`, «вход-заглушка» в DoD этапа 1 и в списке блокеров | В коде: `register`/`login`/`logout`/`me` (`auth.controller.ts`), `JWT_ACCESS_SECRET`/`JWT_ACCESS_TTL` (+ legacy fallback `config/index.ts:30–32,134–138`), `AUTH_MODE` не читается | точечно: §5 (Вход-заглушка) — баннер «исторический раздел: заменено парольным входом в Gate 0, см. `docs/API.md`, `stage9.md`»; §10 (таблица переменных и код конфига) — привести к текущему `.env.example`/`config/index.ts`; §11/§13 — пометить исторические упоминания |
| 8 | `docs/DATA-MODEL.md:69` | «`ProductStatus.ARCHIVED`, `Product.isHidden` и `Shop.isHidden` не имеют UI/эндпоинтов» | Эндпоинты есть: `POST /api/seller/products/:id/archive`, `/restore`, `/unpublish`, `PATCH /api/seller/products/:id/visibility` (API.md:173–177, контроллер, `SellerCatalogService`). Нет только UI (ROADMAP:45, `apps/web/README.md:80–81`) | «…не имеют UI; API lifecycle (archive/restore/unpublish/visibility) реализован в stage 11, UI — нет; для `Shop.isHidden` API отсутствует вовсе: в `shops.controller.ts` только `POST /`, `GET/PATCH /me`, `GET /:slug`, в `shop.dto.ts` поля `isHidden` нет» |
| 9 | `docs/DEMO.md:96–98` | «Ожидаемые цифры: docs: 30 / vectors: 30 / DONE 30» | В том же файле строка 13: «58 товаров, 6 мастерских»; `seed-demo.mjs` — 58 товаров, 6 мастерских | заменить на «docs ≈ 58, vectors ≈ 58, DONE ≈ 58 (по числу опубликованных товаров `seed:demo`)» |
| 10 | `docs/ROADMAP.md:15–16` | таксономия «`Одежда / Аксессуары / Дом / Коллекционное / Канцелярия`» | `seed-categories.mjs` и README:96–100: 5 групп `odezhda`, `dom`, `personalizaciya`, `povsednevnost`, `kollektsionnoe`; «Аксессуары» — не верхний уровень | заменить на актуальные 5 групп |
| 11 | `docs/ROADMAP.md:55` | P2.2 «CI: Postgres pgvector service, lint/typecheck/unit/e2e/web build, `prisma validate`» без отметки о выполнении | `.github/workflows/ci.yml` уже содержит pgvector service, lint, typecheck, api:test, web:check, web:build, prisma:validate (кроме depcruise и api:build — §6) | пометить пункт ✅ и дописать «осталось: depcruise и api:build» |
| 12 | `docs/SECURITY.md:30` | «Медиа-сироты — нет удаления/TTL → cleanup-воркер, bucket policy» | `MediaCleanupWorker` (`media/application/media-cleanup.worker.ts`) и `DELETE /api/media/:id` (`MEDIA_IN_USE`) реализованы в stage 11 (ROADMAP:46, README:175–178) | заменить на «удаление привязанного файла запрещено (`409 MEDIA_IN_USE`); PENDING/READY-сироты чистит `MediaCleanupWorker`; восстановление случайно удалённого — вне MVP» |
| 13 | `docs/reports/02-architecture-overview.md:174` | дерево: «`dev_stages/` — отчёты по этапам 0–13 + README-индекс» | индекс покрывает 0–12, `stage13.md` в индекс не входит | синхронизировать после решения §3 |
| 14 | `docs/ideas/concept.md`, `docs/ideas/category.md` | — | нет H1, статуса и даты; ссылок нет | добавить шапку «черновик, дата, источник» или оставить как есть по решению архитектора (§9) |
| 15 | нет документа | — | `VITE_API_PROXY_TARGET` (`apps/web/vite.config.ts:9`) появился в `331c130`, но не описан ни в README, ни в `apps/web/README.md`, ни в TROUBLESHOOTING; `apps/web/.env.example` отсутствует | добавить короткий раздел в `apps/web/README.md` / TROUBLESHOOTING и (по решению) `apps/web/.env.example` |
| 16 | `docs/reports/01-project-audit.md:734–735` | «на стенде 59 опубликованных товаров и 7 мастерских» против «58/6» в README/DEMO | seed действительно даёт 58 товаров и 6 мастерских; отчёт фиксирует состояние dev-БД на момент аудита | при обновлении шапки отчёта уточнить, что это данные стенда, а не seed |

---

## 6. npm scripts, CI и документация (CI-01, CI-02)

### 6.1 Матрица команд

| Команда | root `package.json` | `apps/api` | `apps/web` | CI (`.github/workflows/ci.yml`) | README | CONTRIBUTING | TESTING.md |
|---|---|---|---|---|---|---|---|
| `lint` | ✅ → оба воркспейса | `eslint .` | `eslint .` | ✅ (шаг 3) | ✅ | ✅ | через `api:check`/`web:check` |
| `typecheck` | ✅ → оба воркспейса | `tsc --noEmit` + `tsconfig.test.json` | оба tsconfig | ✅ (шаг 4) | ✅ | ✅ | через check-команды |
| `depcruise` | ❌ (нет в корне, только `-w art-shop-backend`) | ✅ | — | ❌ | через `check` | через `api:check` | через `api:check` |
| `api:test` | ✅ | `vitest run` + `vitest run --config vitest.e2e.config.ts` (+ `pretest: prisma generate`) | — | ✅ (шаг 5) | ✅ | через `api:check` | ✅ |
| `api:check` | ✅ | `lint → depcruise → typecheck → test` | — | ❌ | описан как `check` | ✅ | ✅ |
| `web:check` | ✅ | — | `lint → typecheck → test` | ✅ (шаг 6) | ✅ | ✅ | ✅ |
| `api:build` | ✅ | `prisma generate && tsc -p tsconfig.build.json` | — | ❌ | ✅ | ✅ | ✅ |
| `web:build` | ✅ | — | `tsc --noEmit && vite build` | ✅ (шаг 7) | ✅ | ✅ | ✅ |
| `prisma:validate` | ✅ | `prisma validate` | — | ✅ (шаг 2) | ✅ | ✅ | ✅ |
| `check:all` | ✅ (`api:check && web:check`) | — | — | ❌ | ✅ | ✅ (ревью) | ✅ |
| `check` | ✅ (алиас `api:check`) | — | — | ❌ | ✅ | ✅ | — |

### 6.2 Находки

1. **CI не запускает `depcruise` и `api:build`** (подтверждает CI-01 плана). `api:check` включает depcruise, `CONTRIBUTING.md:39–47` требует `api:build` перед коммитом, но в workflow этих шагов нет — нарушения границ модулей и ошибки сборки CI не поймает.
2. **Дублирование работы в CI:** `npm run lint` и `npm run typecheck` (шаги 3–4) проверяют оба воркспейса, а `npm run web:check` (шаг 6) повторно запускает web-lint, web-typecheck и тесты.
3. **Порядок шагов и Prisma Client (новое, подтверждено экспериментом).** `apps/api/src/generated/` в `.gitignore` (`git check-ignore` → `.gitignore:16`), в индексе 0 файлов, `postinstall`/`prepare` у `prisma` и `@prisma/client` нет. CI после `npm ci` выполняет `prisma:validate → lint → typecheck → api:test`. `prisma generate` происходит только в `pretest` (внутри `api:test`) и в `api:build`. Проверка на копии `apps/api` без `src/generated` с общими `node_modules`:
   `tsc -p tsconfig.json --noEmit` → `TS2339: Property 'cart' does not exist on type 'PrismaService'` и т. п. (код возврата 1).
   Значит, **на чистом раннере CI падает на шаге `typecheck` до генерации клиента** (локально проблема не видна, потому что `src/generated` уже сгенерирован). `lint` проходит, т. к. `src/generated/**` в `ignores` (`apps/api/eslint.config.js`).
4. **Осиротевшие / недокументированные скрипты:**
   - `apps/api`: `smoke:embeddings` (`node scripts/spike-embeddings.mjs`) — в корне не проброшен, в README не упомянут, описан только в `stage0.md:32` и `.env.example:41`;
   - `apps/api`: `test:unit`, `test:watch`, `test:e2e` — в корне не проброшены (README/TESTING используют `api:test`);
   - `apps/web`: `preview` — не упомянут нигде.
5. **README не индексирует `api:check`** как корневую команду (описан только алиас `check`) — мелочь, но `api:check` есть в корневом `package.json` и в `CONTRIBUTING.md`/`TESTING.md`.
6. **Документированные команды не расходятся с `package.json`** — команд, которых нет в scripts, в README/CONTRIBUTING/TESTING не найдено.
7. **`.env.example` vs `config/index.ts`:** все переменные конфига покрыты (включая `*_WORKER_ENABLED`, `MAINTENANCE_*`, `DEMO_PASSWORD`); `LOG_LEVEL` и `APP_PUBLIC_URL` помечены как зарезервированные; `JWT_REFRESH_*` закомментированы. Расхождений не выявлено.
8. **Docker Compose** (`postgres` + `minio`) согласован с README/DEPLOYMENT (порт 5433, креды `art-shop`/`art-shop-secret`). Не проверялось наличие образа MinIO в текущем окружении (в stage8- и DEMO.md зафиксирован fallback `s3rver`).
9. **Каталог веб-приложения:** `apps/web/.env.local` есть локально и игнорируется; `apps/web/.env.example` отсутствует, хотя `vite.config.ts` читает `VITE_API_PROXY_TARGET` из `.env.local`.

### 6.3 Предложение по CI (на решение архитектора)

**Вариант 1 (минимальное вмешательство, сохраняет диагностику, исправляет порядок):**

```yaml
- run: npm ci
- run: npm run prisma:generate      # ← закрывает падение typecheck на чистом раннере
- run: npm run prisma:validate
- run: npm run lint
- run: npm run typecheck
- run: npm run depcruise -w art-shop-backend
- run: npm run api:test
- run: npm run api:build
- run: npm run web:check
- run: npm run web:build
```

Плюсы: шаги видны по отдельности в логах; минус — web-lint/typecheck считаются дважды (`typecheck` + `web:check`).

**Вариант 2 (свести к `check:all`, как предлагает план CI-01):**

```yaml
- run: npm ci
- run: npm run prisma:generate
- run: npm run prisma:validate
- run: npm run check:all      # api: lint+depcruise+typecheck+unit+e2e, web: lint+typecheck+vitest
- run: npm run api:build
- run: npm run web:build
```

Плюсы: CI повторяет локальную систему проверок 1:1, без дублей. Минусы: при падении в длинном шаге диагностика менее гранулярная (какая именно подкоманда упала — видно только по выводу).

**Вопросы, которые нужно закрыть до правки CI:** нужен ли `depcruise` в CI как отдельный шаг; нужен ли `api:build` (он же перегенерирует Prisma Client); допустимо ли дублирование web-проверок; где гарантировать `prisma generate` — отдельным шагом или через `api:build`. Cline не менял CI.

---

## 7. Кодовая структура и архитектурные границы (этап 3)

| Проверка | Результат |
|---|---|
| `npm run depcruise -w art-shop-backend` | `no dependency violations found (262 modules, 652 dependencies cruised)` |
| Правила depcruise (`apps/api/.dependency-cruiser.cjs`) | `no-cross-module-internals`, `no-circular`, `domain-is-pure`, `prisma-not-in-domain-or-application`, `prisma-client-only-in-infrastructure`; все severity `error` |
| Границы модулей (`search` ↔ `catalog`/`cart`/`orders`) | `search-schema-isolation.spec.ts` присутствует и проходит в unit-прогоне; depcruise не пропускает импорт внутренних слоёв чужого модуля |
| `process.env` | в `apps/api/src` встречается **только** в `shared/kernel/config/index.ts`; в `apps/web/src` — нигде. В `apps/api/scripts/*.mjs` — ожидаемо (скрипты на `dotenv`). Замечание: авто-проверки этого правила в `npm run check` нет (в baseline §3/§10 упомянуты «grep-правила», но в `eslint.config.js` и в скриптах их нет) — это не нарушение кода, а отсутствующий guard |
| `Prisma` вне `infrastructure` | по depcruise — нарушений нет (`src/generated/prisma` только из `shared/database` и `modules/*/infrastructure`) |
| TODO/FIXME/HACK в исходниках | не найдено (`git grep` по `apps/api/src`, `apps/web/src`) |
| `createRequire`/`new Function` | не найдено |
| Мёртвые файлы | полный аудит (knip/ts-prune) не выполнялся — этих инструментов в проекте нет, добавлять зависимости в рамках аудита не стал. Явно осиротевших файлов не замечено; осиротевшие **npm-скрипты** перечислены в §6.2 п.4 |
| Тесты, не подключённые к запуску | не найдено: `vitest.config.ts` подхватывает `src/**/*.spec.ts` (38 файлов), `vitest.e2e.config.ts` — `test/e2e`/`test/integration` (12 файлов), web — `src/**/*.test.{ts,tsx}` (13 файлов) |
| Пустые каталоги (локально, в git не попадают) | `apps/api/src/modules/payments/domain` — пустой; в git его нет. Не проблема репозитория |
| Секреты/артефакты | в индексе только `apps/api/.env.example`; `.env`, `.env.local`, `*.log`, `dist/`, `src/generated/`, `.cline/` игнорируются |

Нарушений архитектурных правил `CONTRIBUTING.md` инструментами проекта не выявлено. Единственный «теневой» пункт — `PRISMA`-генерируемый клиент не коммитится и не генерируется в CI до `typecheck` (§6.2 п.3).

---

## 8. Кандидаты на cleanup с оценкой риска

| # | Действие | Риск | Обоснование / условие |
|---|---|---|---|
| 1 | `README.md`: обновить строки 10–25 (список документации), 22 (диапазон этапов), 27–28 (пути), 37–40 (Gate 0 exception) | низкий | только текст; проверено, что ни одна команда/путь не исчезнет; §5.2 п.1–4 |
| 2 | `docs/dev_stages/README.md`: добавить строку этапа (по решению §3) и, при переименовании, поправить ссылку на `stage8-` | низкий | индекс — единственный файл со ссылкой на `stage8-.md` |
| 3 | `docs/ROADMAP.md`: строки 15–17 (таксономия/числа) и 55 (P2.2 CI) | низкий | текст; факты подтверждены `seed-categories.mjs` и `ci.yml` |
| 4 | `docs/SECURITY.md:30` — медиа-сироты | низкий | факт подтверждён кодом (`MediaCleanupWorker`, `DELETE /api/media/:id`) |
| 5 | `docs/DATA-MODEL.md:69` — про `ARCHIVED`/`isHidden` | низкий | уточнить формулировку: API для товара есть, для `Shop.isHidden` — нет |
| 6 | `docs/DEMO.md:96–98` — цифры 30/30/30 → 58 | низкий | противоречит строке 13 того же файла и seed |
| 7 | `docs/reports/02-architecture-overview.md:174` — дерево `dev_stages 0–13` | низкий | правится вместе с решением по индексу |
| 8 | `docs/ARCHITECTURE-MVP.md` — точечные баннеры/правки §5, §10, §11, §13 | средний | документ 109 KB; править только перечисленные места, не переписывать; форма — на согласование (баннер раздела vs замена таблицы env) |
| 9 | Шапки статусов у `ARCHITECTURE-0.0.md`, `ARCHITECTURE-MVP.md`, `reports/01`, `reports/02` | низкий | только шапка; смысл текста не меняется |
| 10 | Переименование `docs/dev_stages/stage8-.md` → `stage8.md` + правка ссылки в индексе | средний | меняется имя файла; проверено: Markdown-ссылка одна (`docs/dev_stages/README.md:17`), бэктик-упоминаний `stage8-` в репозитории нет (кроме плана и этого отчёта) |
| 11 | `docs/dev_stages/stage13.md`: баннер/H1/переименование или слияние со `stage12.md` | средний | есть уникальные детали; удаление — только по решению архитектора |
| 12 | Переименование `docs/analis/` → `docs/analysis/` (или `product/`) + README в каталоге | средний | ссылок на файлы внутри нет; упоминание каталога только в дереве `02-architecture-overview.md:174`; бинарники не трогать |
| 13 | `docs/ideas/concept.md`, `category.md`: шапка «черновик/дата» или включение в индекс | низкий | содержимое не менять по смыслу |
| 14 | CI: добавить `prisma:generate`, `depcruise`, `api:build`; решить по `check:all` | средний | меняется поведение CI; варианты в §6.3; без согласования не трогать |
| 15 | Скрипты: пробросить `smoke:embeddings` (или описать в README), описать/убрать `preview`, задокументировать `test:unit`/`test:e2e` | низкий | удаление скриптов не предлагается; только документация/проброс |
| 16 | Документировать `VITE_API_PROXY_TARGET` (+ решить про `apps/web/.env.example`) | низкий | новый env из `331c130`, сейчас не описан |
| 17 | Удаление `docs/reports/*`, `docs/dev_stages/*`, `docs/analis/*`, `docs/ideas/*` | **высокий / запрещено без решения** | план прямо запрещает массовое удаление; ценности файлов подтверждены (история решений, продуктовые материалы) |
| 18 | `prisma db push`, правка применённых миграций, правка бизнес-логики/API | **запрещено** | вне рамок cleanup |

---

## 9. Вопросы, требующие решения архитектора

1. **`stage13.md`.** Какой вариант: **A** (оставить оба файла, дополнить `stage12.md` уникальными деталями, в `stage13.md` — баннер «альтернативная редакция» + H1; в индексе одна строка этапа 12), **B** (A + переименовать `stage13.md` → `stage12-alt.md` / `stage12-agent-report.md`), **C** (перенести детали в `stage12.md` и удалить `stage13.md`)?
2. **`stage8-.md`.** Переименовывать ли в `stage8.md` (ссылка одна — индекс) или оставить имя как есть и только пояснить его в индексе?
3. **`docs/analis/`.** Оставлять имя `analis` или переименовать в `analysis` (или `product`)? Нужен ли `docs/analis/README.md` с назначением материалов (два `.docx` и PNG) и строка в README?
4. **`docs/ideas/concept.md` и `category.md`.** Добавить шапку «черновик, дата, источник» и строку в индексе/README или оставить файлы без изменений?
5. **Целевая структура `docs/` (этап 4).** План предлагает дерево `architecture/ operations/ planning/ reports/ ideas/ analysis/`. Рекомендация Cline: **не перемещать** существующие каталоги (плоская структура уже понятна, ссылки в бэктиках по всему репозиторию), а добавить `docs/README.md` — карту документации с source of truth для каждой темы и статусами. Подтвердите: (а) `docs/README.md` + без перемещений; (б) `docs/README.md` + частичные перемещения (указать какие); (в) полная реорганизация по дереву плана.
6. **CI (CI-01).** Вариант 1 (пошагово + `prisma:generate`, `depcruise`, `api:build`) или вариант 2 (`check:all` + сборки)? Подтвердите также необходимость шага `prisma:generate` до `typecheck` (см. §6.2 п.3 — на чистом раннере `typecheck` сейчас должен падать).
7. **`ARCHITECTURE-MVP.md` (DOC-06).** Достаточно ли точечных баннеров у §5/§10/§11/§13 и правки таблицы переменных §10 под текущий `.env.example`, или нужно переписать §5 полностью под парольный вход (и тогда — где хранить историческую версию)?
8. **README (DOC-01/DOC-07).** Добавлять ли в список документации `docs/ideas/*`, `docs/analis/*`, `docs/reports/01-project-audit.md`, `docs/dev_stages/README.md`, а также ссылку на новый `docs/README.md` (если он появится)? Устраивает ли предложенная формулировка по путям (§5.2 п.4)?
9. **`VITE_API_PROXY_TARGET`.** Нужны ли `apps/web/.env.example` и раздел в `apps/web/README.md`/`TROUBLESHOOTING.md`?
10. **Скрипты.** Пробрасывать ли `smoke:embeddings` в корень/README? Что делать с `apps/web` `preview` (описать или удалить)?
11. **`process.env` guard.** Нужно ли добавлять автоматическую проверку (eslint `no-restricted-properties`/depcruise-подобное правило или grep-шаг в `check`) — сейчас правило декларируется, но не проверяется автоматически?
12. **Судьба отчётов аудита.** Оставлять ли `docs/ARTIMA_CLINE_CLEANUP_PLAN.md` и `docs/reports/cleanup-baseline.md` в репозитории (и коммитить ли их), или это временные файлы вне git? Напоминаю: план запрещает коммитить и пушить без прямого указания.

---

## 10. Что не проверялось / ограничения аудита

- Содержимое `.docx` и изображения в `docs/analis/` не разбиралось (бинарники); оценка — по именам, размеру и упоминанию в дереве отчёта №2.
- Живой API, `seed:demo`, наполнение dev-БД и S3/MinIO не запускались; состояние dev-стенда не проверялось (только `art_shop_test` в рамках e2e).
- `docs/API.md` сверялся выборочно (auth, media, seller lifecycle, categories) с контроллерами; полный поэндпоинтный diff не выполнялся (в `docs/reports/02-architecture-overview.md` §8 есть готовый реестр эндпоинтов).
- `ARCHITECTURE-0.0.md` и `ARCHITECTURE-MVP.md` не вычитывались целиком — поиск устаревших мест шёл по ключевым словам (`dev-login`, `AUTH_MODE`, `AUTH_*`, `stageN`, `analis` и т. п.).
- Анализ мёртвого кода/экспортов инструментами (knip/ts-prune) не выполнялся — зависимостей не добавлял.
- Реальные прогоны GitHub Actions не проверялись (нет доступа к логам CI); вывод о падении `typecheck` на чистом раннере сделан по коду и воспроизведён локально на копии без `src/generated`.
- Доступность образа MinIO в текущем окружении не проверялась.

---

## 11. Следующий шаг

1. Архитектор отвечает на вопросы §9 (особенно 1, 5, 6).
2. После утверждения: этап 4 (целевая структура `docs/` + `docs/README.md`) → этап 5 (правки документации по §5.2/§8) → этап 6 (CI/скрипты по выбранному варианту) → этап 7 (переименования с повторной проверкой всех ссылок, включая бэктик-пути).
3. После каждого шага — повторный прогон проверок из §1.4 и отчёт по формату §8 плана.

**Итог первого запуска:** этапы 0–3 выполнены, изменений в коде, конфигах, существующих документах и данных нет; единственный созданный файл — этот отчёт.


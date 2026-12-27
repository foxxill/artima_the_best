---
name: artima-development
description: Единый базовый скилл разработки ARTIMA (репозиторий art_shop). Использовать для любых задач в apps/api, apps/web, apps/prisma и docs — маршрутизация чтения, проверки, ведение документации, экономия контекста.
---

# ARTIMA — базовый скилл разработки

Постоянные правила уже загружены из `.clinerules/` (00-core, 10-workflow, 20-docs, 30-tokens). При конфликте приоритет у `.clinerules/00-core.md`. Этот файл — навигация и процедуры.

## 0. Первые 30 секунд
1. Открой `docs/STATUS.md` — единственный источник «где мы» (HEAD, цикл, этап, реализовано/нет).
2. Определи область: api / web / prisma / docs.
3. Прочитай только то, что указано в §2. Не читай `docs/history/**`, `docs/architecture/MVP.md`, `TARGET-baseline-3.0.md`, `docs/main_spec/**`, `docs/product/research/**`.
4. Если задача = этап активного плана (`docs/product/product-map-plan-v1.md`) — это готовое ТЗ, реализуй без перепланирования.

## 1. Авторитеты (один источник на тему)
| Тема | Файл |
|---|---|
| Текущее состояние | `docs/STATUS.md` |
| Продукт «что должно быть» | `docs/product/PRODUCT_MAP.md` (читай только нужный раздел) |
| Активный план | `docs/product/product-map-plan-v1.md` (нужный этап) |
| Архитектура как есть | `docs/ARCHITECTURE.md` §3–§6 |
| HTTP-контракт | `docs/API.md` (секция ресурса) |
| Данные и инварианты | `docs/DATA-MODEL.md` + `apps/api/prisma/schema/*.prisma` |
| Правила разработки | `CONTRIBUTING.md` |
| Тесты | `docs/TESTING.md` |
| Эксплуатация | `docs/DEPLOYMENT.md`, `docs/TROUBLESHOOTING.md` |
| Безопасность | `docs/SECURITY.md` |
| Приёмка | `docs/DEMO.md` |
| Решения | `docs/decisions/*.md` |
| Индекс | `docs/README.md` |

## 2. Маршрутизация задач
| Задача | Читать |
|---|---|
| backend: домен/сервис | `ARCHITECTURE.md` §3–§5 диапазоном + затрагиваемый модуль |
| backend: API/DTO | секция `API.md` по ресурсу (grep по `##` → read_files с диапазоном), контроллер, DTO, `apps/web/src/api/*-types.ts` |
| БД/миграция | `DATA-MODEL.md` по схеме + `prisma/schema/<schema>.prisma` + последние миграции |
| web | раздел `apps/web/README.md` + фича + `src/api` |
| тесты | нужный блок `TESTING.md` |
| стенд/приёмка | `DEMO.md` §1–§2 + сценарий |
| docs/индексы | `docs/README.md`, затем только затронутые файлы |

## 3. Жёсткие правила (сжато)
- Модуль = папка в `apps/api/src/modules/<name>` со слоями `domain → application → infrastructure → presentation`; публичный контракт — только `index.ts`.
- Чужие модули — только через `index.ts`; внутренние слои других модулей запрещены.
- Prisma Client — только `src/generated/prisma`, только `infrastructure/` и `shared/database/`; `@prisma/client` запрещён.
- `domain/` без Nest/Prisma; `application/` без `shared/database`; `process.env` — только в `shared/kernel/config` и `prisma.config.ts`.
- ESM: относительные импорты с `.js`. Не включать `consistent-type-imports`.
- Деньги — целые копейки (`*Minor`); `Decimal`/float запрещены. Модерация, статусы, остатки — с CHECK в БД.
- Миграции: `npm run migrate:dev -- --create-only`; `db push` запрещён; применённые миграции не редактируются.
- Реальные внешние сервисы — только через порт + fake/dev-реализацию. Платёж — `FakePaymentProvider`.
- Полный список: `CONTRIBUTING.md`. Архитектурные запреты проверяет `npm run depcruise` внутри `apps/api`.

## 4. Проверки по области
| Изменено | Минимум |
|---|---|
| web | `npm run web:check` или точечный `vitest` |
| api домен/сервис | `npm run test:unit -w art-shop-backend -- <путь>` |
| контроллер/DTO | unit + e2e затронутого сценария |
| схема/миграция | `prisma:validate` → миграция `--create-only` → `prisma:generate` → integration/e2e |
| рисковая/сквозная логика | `npm run api:check` / `npm run web:check` |
| закрытие этапа | `api:check` + `web:check` (+ сборки) |

E2E/интеграция — Postgres :5433, БД `art_shop_test`, два прогона одновременно не запускать. Внешние запросы в тестах запрещены; фейки — `FakeEmbeddingProvider`, `InMemoryObjectStorage`, `FakePaymentProvider`.

## 5. Ведение документации
| Изменение | Что обновить |
|---|---|
| контракт API | `API.md` + `apps/web/src/api/*-types.ts` |
| схема/инвариант БД | `DATA-MODEL.md` (+ миграция) |
| архитектура, границы, воркеры | `ARCHITECTURE.md` |
| тесты/стенд/сбои | `TESTING.md`, `DEPLOYMENT.md`, `TROUBLESHOOTING.md` |
| поведение для приёмки | `DEMO.md` (сценарий) |
| архитектурное решение | ADR в `docs/decisions/` |
| закрытие этапа | `STATUS.md` + журнал плана + отчёт `docs/history/dev_stages/` |

Правила: документация описывает фактическую реализацию; незаконченное не помечается готовым; `docs/history/**` не переписывается; статусы не дублируются в нескольких файлах (единственный — `STATUS.md`).

## 6. Автономность и границы
Делай сам: чтение кода, правки в рамках задачи, тесты, обновление затронутых доков.
Спроси/остановись только если: (1) потеря или сброс данных; (2) секреты, деньги, реальный платёж; (3) несовместимое изменение API без альтернативы; (4) план противоречит коду.

## 7. Формат отчёта (≤10 строк)
```
Сделано: …
Файлы: …
Проверки: <команда> → <факт>
Риски/ограничения: …
Далее: …
```

## 8. Антипаттерны
- Читать историю/целевые документы и пересказывать их в ответе.
- Запускать `check:all` на каждую мелкую правку.
- Копировать правила или инвентарь модулей в новые документы.
- Дублировать текст `API.md`/`CONTRIBUTING.md` в других файлах.
- Придумывать маршруты/поля без сверки с `API.md` и кодом.
- Переписывать рабочий модуль «красивее».
- Подключать скиллы из `.cline/disabled-skills/`.

## 9. Факты репозитория
Актуальные пути, модули, схемы, воркеры, команды и CI — `.cline/skills/artima-development/references/artima-repo-facts.md`.
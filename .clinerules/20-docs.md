# Документация: что читать и что обновлять

## Авторитеты (один источник на тему)
| Тема | Файл |
|---|---|
| Текущее состояние (HEAD, цикл, этап, реализовано/нет) | `docs/STATUS.md` |
| Продукт: что должно быть | `docs/product/PRODUCT_MAP.md` |
| Активный план работ | `docs/product/product-map-plan-v1.md` |
| Архитектура как есть | `docs/ARCHITECTURE.md` |
| HTTP-контракт | `docs/API.md` |
| Схема БД и инварианты | `docs/DATA-MODEL.md` + `apps/api/prisma/schema/*.prisma` |
| Правила разработки | `CONTRIBUTING.md` |
| Тесты | `docs/TESTING.md` |
| Эксплуатация | `docs/DEPLOYMENT.md`, `docs/TROUBLESHOOTING.md` |
| Безопасность | `docs/SECURITY.md` |
| Приёмка | `docs/DEMO.md` |
| Решения | `docs/decisions/*` |
| Индекс документации | `docs/README.md` |

## Минимальный набор чтения
| Задача | Читать |
|---|---|
| backend-домен/сервис | `ARCHITECTURE.md` §3–§5 (диапазоном) + затрагиваемый код |
| API-контракт | секцию `API.md` по ресурсу (найти grep по `##`), контроллер, DTO, `apps/web/src/api/*-types.ts` |
| схема БД | `DATA-MODEL.md` по схеме + `prisma/schema/<schema>.prisma` + свежие миграции |
| web | нужный раздел `apps/web/README.md` + фича |
| тесты | нужный блок `TESTING.md` |
| приёмка/стенд | `DEMO.md` §1–§2 + нужный сценарий |
| «где мы» | `STATUS.md` (без чтения планов целиком) |

## Не читать без прямой просьбы
`docs/history/**`, `docs/architecture/MVP.md`, `docs/architecture/TARGET-baseline-3.0.md`, `docs/main_spec/**`, `docs/product/research/**`.

## Когда обновлять
- изменился контракт → `API.md` (+ типы web);
- изменилась схема/инвариант → `DATA-MODEL.md` (+ миграция);
- изменилась архитектура/границы/воркеры → `ARCHITECTURE.md`;
- изменились тесты/стенд → `TESTING.md` / `DEPLOYMENT.md` / `TROUBLESHOOTING.md`;
- новое архитектурное решение → короткий ADR в `docs/decisions/`;
- статус этапа — только `STATUS.md`, журнал плана, отчёт этапа.

Не обновляй документацию «на всякий случай» и не пересказывай в ней код.
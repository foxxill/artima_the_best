# «Демо v2» · Этап 0 — база документации и фиксация плана

**Дата:** 2026-12-24. **Статус:** закрыт. **План:** [`docs/product/demo-v2-plan.md`](../../product/demo-v2-plan.md).

## Что сделано

1. Создан нормативный план «Демо v2» (`docs/product/demo-v2-plan.md`): решения владельца
   (закрытый демо-стенд, ручное подтверждение fake-оплаты, регистрация без изменений,
   админка с категориями/покупателями/заказами, работа строго по плану), разрывы из аудита,
   список «вне плана», правила, порядок миграций, DoD этапа, журнал статусов и этапы 0–7
   с путями, аналогами и критериями приёмки.
2. На план сослались все входные точки: `docs/README.md` (карта и таблица источников истины),
   `README.md` (таблица документации + шаг первого запуска с `apps/web/.env.example`),
   `docs/ROADMAP.md` (раздел «Текущий цикл — Демо v2»).
3. Исправлены расхождения документации с кодом:
   - `docs/ARCHITECTURE.md` — срез HEAD `ba9d5ad`; §10 переписан: отзывы, роли команды и
     админка `/admin` существуют; перечислены реальные пробелы (раздел отзывов, CRUD
     категорий, покупатели, заказы, галерея товара в кабинете);
   - `docs/API.md` — добавлены `GET /api/shops`, `GET|POST /api/shops/me/application`
     (с полями заявки), новый раздел «Админка (роли команды)» (`admin/staff`, `admin/shops`,
     `admin/products`) и коды `OWN_SHOP_MODERATION`, `CANNOT_REVOKE_OWN_ADMIN` в реестре;
   - `apps/web/README.md` — в таблицу маршрутов добавлены `/brands` и `/admin/*`, блок
     «Следующие этапы» заменён на факт, в «Чего в UI пока нет» перечислены актуальные пробелы;
   - `docs/SECURITY.md` — строки об отсутствующих админ-разделах со ссылкой на план;
   - `docs/DEPLOYMENT.md` — закрытый стенд: basic-auth/allowlist перед всем `server`;
   - `docs/TESTING.md` — ссылка на план как на перечень проверок цикла;
   - `apps/web/.env.example` — новый шаблон с `VITE_API_PROXY_TARGET`;
   - `apps/api/src/shared/kernel/config/index.ts` — устаревший комментарий к `APP_PUBLIC_URL`.

## Файлы

Созданы:
- `docs/product/demo-v2-plan.md`
- `apps/web/.env.example`
- `docs/history/dev_stages/demo-v2-stage0.md` (этот отчёт)

Изменены:
- `docs/README.md`, `README.md`, `docs/ROADMAP.md`
- `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/SECURITY.md`, `docs/DEPLOYMENT.md`, `docs/TESTING.md`
- `apps/web/README.md`
- `apps/api/src/shared/kernel/config/index.ts` (только комментарий)

## Решения

Решений сверх плана не принималось. В плане явно зафиксированы три уточнения, найденных при
сверке с кодом:
- у возврата отзывов (`restore`) в API нет списка скрытых отзывов — этап 3 включает новый
  read-endpoint `GET /api/admin/reviews`;
- этапы 3–6 не требуют миграций: `Review.status`, `Category` и `Account.status` уже есть;
- security headers этапа 7 делаются middleware без новой зависимости (helmet не добавляем),
  CSP/HSTS — на reverse proxy.

## Проверки

- `grep` по `docs/` и `apps/web/README.md`: утверждений «отзывов и админки нет»,
  «Следующие этапы: каталог/карточка/Brand Space», среза `005e4d0` не осталось
  (единственное совпадение — сам этот отчёт с перечнем удалённых формулировок);
- новые относительные ссылки на план проверены: `docs/product/demo-v2-plan.md` существует,
  ссылки из `docs/README.md`, `README.md`, `docs/ROADMAP.md`, `docs/ARCHITECTURE.md`,
  `apps/web/README.md` ведут на него;
- `git check-ignore -v apps/web/.env.example` — файл не игнорируется (правило `!.env.example`);
- `npm run prisma:validate` — схема валидна;
- `npm run typecheck` (api + web) — зелёный, ошибок нет;
- полный `npm run check:all` (lint, depcruise, unit, e2e, vitest) не запускался: в этом
  этапе изменены только документация и комментарий в конфиге, поведение не менялось, а e2e
  требует поднятой БД. Первым шагом этапа 1 выполнить `npm run check:all` и зафиксировать
  результат в его отчёте.

## Ограничения и риски

- план описывает этапы 1–7, код по ним ещё не начат;
- `docs/product/demo-v1-plan.md` и `docs/history/*` не редактировались (правило репозитория);
- оценка сроков этапов в плане не делалась — план задаёт порядок и критерии, не календарь.

## Следующий шаг

Этап 1 — «UI-фундамент: единый стиль, уведомления, доступность»
(`docs/product/demo-v2-plan.md`, раздел «Этап 1»).

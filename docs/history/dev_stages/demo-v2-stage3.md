# «Демо v2» · Этап 3 — Админка: отзывы (список скрытых и возврат)

**Дата:** 2026-12-24. **Статус:** закрыт по коду и автоматическим проверкам.
**План:** [`docs/product/demo-v2-plan.md`](../../product/demo-v2-plan.md), раздел «Этап 3».

## Что сделано

1. **API: `GET /api/admin/reviews`.** `AdminReviewsController` получил список с ролью
   `ADMIN`/`MODERATOR`: `status` (`HIDDEN` по умолчанию, `VISIBLE`), `cursor`, `limit`
   (20, максимум 50); DTO `adminReviewListQuerySchema` (`ZodValidationPipe`), неизвестный
   `status` — `422 VALIDATION_ERROR`, невалидный курсор — `422 INVALID_CURSOR`.
2. **Домен и репозиторий.** `ReviewRepository.listForModeration` возвращает строки с
   последним событием (`events` с `take: 1`) и `nextCursor`; порядок `updatedAt DESC,
   id DESC`, keyset по паре `(updatedAt, id)`; курсор — `domain/moderation-cursor.ts`
   (base64url `v1|updatedAt|id`, проверка даты и id по образцу `listing-cursor.ts`).
3. **Порт `shops`.** `reviews` теперь зависит от `shops`: названия товара и бренда берутся
   через `CatalogService.getListItemsByIds` и `ShopsService.getShopsByIds` (как в
   `community`), у скрытого/удалённого товара `productTitle: null`, неизвестный бренд —
   `shopName: null`. `authorUserId` и `orderId` в ответ не входят.
4. **Web: слой API.** `api/reviews.ts` — `listAdminReviews({ status, cursor, limit })` и
   `restoreReview(id, input)`; `api/types.ts` — `AdminReviewEvent`, `AdminReviewItem`,
   `AdminReviewList`, `AdminReviewListQuery`.
5. **Web: раздел «Отзывы».** Новый `features/admin/ReviewsPage.tsx`: фильтр
   «Скрытые»/«Видимые» (`Chip`), `useInfiniteQuery` с кнопкой «Показать ещё», карточка
   отзыва (автор, звёзды, товар и бренд с подписью для `null`, текст, статус-бейдж, даты,
   последнее решение модератора) и форма возврата с обязательной внутренней причиной
   (inline-ошибка `role="alert"`, необязательное сообщение автору). После успеха — тост
   «Отзыв возвращён на витрину» и инвалидация `['admin-reviews']`, `reviews`,
   `review-eligibility`.
6. **Навигация.** Вкладка «Отзывы» в `AdminLayout` (роли `ADMIN`, `MODERATOR`) и маршрут
   `/admin/reviews` в `App.tsx` с `RequireRole`. Кнопка «Скрыть» на странице товара
   (`ReviewsBlock`) не менялась.
7. **Тесты.**
   - API unit: новый `domain/moderation-cursor.spec.ts` (2: кодек и мусор/чужая
     версия/битая дата); `review.service.spec.ts` (+5: маппинг имён и события, `null` при
     отсутствии, декод курсора, `422` без запроса, пустая страница без портов; фикстура
     получила `shops` и `listForModeration`);
   - API e2e: `reviews.e2e-spec.ts` (+1: гость `401`, покупатель `403`, `422` на статус и
     курсор, скрытые по умолчанию, `limit=1` + `nextCursor`, поля элемента и `lastEvent`,
     фильтр `VISIBLE`, возврат из списка);
   - web: новый `api/reviews.test.ts` (3: query string, запрос без параметров, `POST
     /restore`); новый `features/admin/ReviewsPage.test.tsx` (4: список скрытых, возврат
     с обязательной причиной, переключение фильтра, видимый отзыв и подписи `null`).
8. **Документация.** `docs/API.md` (маршрут, ответ, курсор и `INVALID_CURSOR`),
   `docs/ARCHITECTURE.md` (§3: ответственность `reviews`, зависимость от `shops`; §10:
   список модерации и актуальные пробелы), `docs/SECURITY.md` (строка про отсутствие
   страницы отзывов удалена), `docs/DATA-MODEL.md` (заметка о keyset-чтении и индексе),
   `apps/web/README.md` (маршрут `/admin/reviews`, описание раздела, тесты),
   `docs/DEMO.md` (§4.4 шаг 5 — возврат отзыва, §4.8, §7).

## Файлы

Созданы:
- `apps/api/src/modules/reviews/domain/moderation-cursor.ts`
- `apps/api/src/modules/reviews/domain/moderation-cursor.spec.ts`
- `apps/web/src/features/admin/ReviewsPage.tsx`
- `apps/web/src/features/admin/ReviewsPage.test.tsx`
- `apps/web/src/api/reviews.test.ts`
- `docs/history/dev_stages/demo-v2-stage3.md` (этот отчёт)

Изменены (API):
- `modules/reviews/domain/review.entity.ts` (событие, запись модерации, курсор)
- `modules/reviews/domain/review.repository.ts` (`listForModeration`, типы query/page)
- `modules/reviews/infrastructure/prisma-review.repository.ts` (выборка с `events`,
  курсор)
- `modules/reviews/application/dto/review.dto.ts` (`adminReviewListQuerySchema`)
- `modules/reviews/application/review.service.ts` (порт `shops`, `listForModeration`, типы
  `AdminReviewList*`)
- `modules/reviews/presentation/admin-reviews.controller.ts` (`GET`)
- `modules/reviews/reviews.module.ts` (`ShopsModule`)
- `modules/reviews/index.ts` (экспорт новых типов)
- `modules/reviews/application/review.service.spec.ts`, `test/e2e/reviews.e2e-spec.ts`

Изменены (web):
- `api/reviews.ts`, `api/types.ts`
- `features/admin/AdminLayout.tsx`, `app/App.tsx`

Документация: `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DATA-MODEL.md`,
`docs/SECURITY.md`, `docs/DEMO.md`, `apps/web/README.md`,
`docs/product/demo-v2-plan.md`, `docs/history/dev_stages/README.md`.

## Решения

- **Отдельной миграции нет.** План считает существующий индекс
  `@@index([productId, status, createdAt])` достаточным для демо-объёмов; глобальная
  сортировка по `updatedAt, id` идёт seq scan по `reviews.Review`. Кандидат на
  оптимизацию (индекс `[status, updatedAt, id]`) зафиксирован в `docs/DATA-MODEL.md`.
- **Названия через порты, а не SQL-джойн.** `catalog.getListItemsByIds` отдаёт только
  видимые товары, поэтому у скрытого/снятого товара `productTitle: null` — это ожидаемое
  поведение по плану; UI показывает «Товар скрыт или удалён». Бренд берётся актуальным из
  `shops`, имя автора — снимок `authorName`.
- **Курсор `(updatedAt, id)`.** Отзывы с одинаковым временем правки не теряются и не
  дублируются: условия `updatedAt < cursor.updatedAt OR (updatedAt = … AND id < …)`,
  сортировка `updatedAt DESC, id DESC`, формат и валидация — как у `listing-cursor`.
- **Батч-запрос названий.** `Promise.all` по уникальным `productId` и `shopId`; пустая
  страница не ходит в порты вовсе.
- **`lastEvent` включает `action`.** В плане перечислены `internalReason`,
  `publicMessage`, `actorUserId`, `createdAt`; добавлен `action` (`HIDE`/`RESTORE`), без
  него карточка не может показать, каким было последнее решение (важно во вкладке
  «Видимые»).

## Проверки

- `npm run check:all` — **exit 0** (API: eslint → depcruise → typecheck → unit 47 файлов /
  319 тестов → e2e 24 файла / 157 тестов; web: eslint → tsc → vitest 37 файлов / 126
  тестов).
- `npm run api:build` — exit 0; `npm run web:build` — exit 0 (предупреждение Vite о чанке
  628.51 kB / 176.83 kB gzip — существующее ограничение сборки).
- Точечно: `npm run test:unit -w art-shop-backend -- src/modules/reviews` (2 файла / 22
  теста), `npm run test:e2e -w art-shop-backend -- test/e2e/reviews.e2e-spec.ts` (5 тестов),
  `npm run test -w art-shop-web -- src/features/admin/ReviewsPage.test.tsx
  src/api/reviews.test.ts` (2 файла / 7 тестов).

## Ограничения и риски

- ручной браузерный сценарий «скрыть отзыв → он исчезает из `average` → вернуть в
  `/admin/reviews` → снова виден» (`docs/DEMO.md` §4.4) в этом окружении не выполнялся —
  нужен живой стенд;
- ручные прогоны этапа 1 (375 px / клавиатура, `docs/DEMO.md` §4.8) и этапа 2
  («товар → фото/категория → отмена заказа», §4.2/§4.4) всё ещё не закрыты;
- живой стенд может содержать больше отзывов, чем тестовая БД: пагинация списка
  проверена e2e на двух отзывах с `limit=1`, на больших объёмах поведение то же
  (keyset), но визуально «Показать ещё» стоит проверить вручную.

## Следующий шаг

Этап 4 — «Админка: категории (CRUD и проекция поиска)» (`docs/product/demo-v2-plan.md`,
раздел «Этап 4»).
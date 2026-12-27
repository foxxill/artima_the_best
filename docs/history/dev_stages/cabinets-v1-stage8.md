# «Кабинеты v1» — этап 8: ответ бренда на отзыв

**Дата:** 2026-12-27.
**План:** [`docs/product/cabinets-v1-plan.md`](../../product/cabinets-v1-plan.md), этап 8.
**Статус:** закрыт полностью — миграция применена, e2e прогон зелёный (стенд на `5433` поднят).

## 1. Что сделано

- схема `reviews`: модель `ReviewReply` (`reviewId @unique`, `shopId`, `authorUserId`, `text`,
  каскад от `Review`, индекс `[shopId, createdAt]`); миграция
  `20261227120000_review_replies` + CHECK `ReviewReply_text_chk` (2–2000 после trim);
- порт `ReviewRepository`: `listVisibleWithReplies` (публичная выдача одной выборкой с ответом),
  `listByShop` (keyset `createdAt DESC, id DESC`), `findReplyByReview`, `upsertReply`;
- `ReviewService`: `reply(ownerUserId, reviewId, text)` — мастерская через `shops.getMyShop`
  (`404 SHOP_NOT_FOUND`), чужой отзыв `404 REVIEW_NOT_FOUND`, upsert единственного ответа;
  `listForSeller` — все статусы, названия товаров через `catalog`, `422 INVALID_CURSOR`;
- публичный `GET /api/products/:productId/reviews`: в элементе появился
  `sellerReply: { text, createdAt, updatedAt } | null` (только у `VISIBLE`);
- `SellerReviewsController`: `GET /api/seller/reviews`, `PUT /api/seller/reviews/:id/reply`
  (`@Roles('SELLER')`), zod-схемы `sellerReviewListQuerySchema` и `replyToReviewSchema`;
- домен: `seller-review-cursor.ts` (`s1|createdAt|id`) — отдельный формат, админский курсор
  модерации (`v1|updatedAt|id`) не менялся;
- web: `api/reviews.ts` (`listSellerReviews`, `replyToReview`), типы `ReviewReply`/`SellerReview`/
  `SellerReviewList`, блок «Ответ бренда» в `ReviewsBlock`, страница `/seller/reviews`
  (`SellerReviewsPage`: фильтр «Все / Видимые / Скрытые», форма 2–2000 со счётчиком,
  «Опубликовать ответ» / «Изменить ответ»), вкладка «Отзывы» в `SellerNav`, маршрут в `App.tsx`;
- тесты: unit 7 новых в `review.service.spec.ts`, e2e `test/e2e/seller-reviews.e2e-spec.ts`
  (6 сценариев), web `SellerReviewsPage.test.tsx` (4) и 2 новых в `ReviewsBlock.test.tsx`;
- e2e-инфраструктура: `test/global-setup.ts` чистит `reviews.ReviewReply` перед прогоном
  (иначе `TRUNCATE "Review"` падает на FK).

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261227120000_review_replies/migration.sql`;
- `apps/api/src/modules/reviews/domain/seller-review-cursor.ts`;
- `apps/api/src/modules/reviews/presentation/seller-reviews.controller.ts`;
- `apps/api/test/e2e/seller-reviews.e2e-spec.ts`;
- `apps/web/src/features/seller/SellerReviewsPage.tsx` + `.test.tsx`.

Изменены:

- `apps/api/prisma/schema/reviews.prisma`, `apps/api/src/modules/reviews/reviews.module.ts`,
  `index.ts`, `domain/review.entity.ts`, `domain/review.repository.ts`,
  `application/review.service.ts` (+ spec), `application/dto/review.dto.ts`,
  `infrastructure/prisma-review.repository.ts`, `apps/api/test/global-setup.ts`;
- `apps/web/src/api/types.ts`, `apps/web/src/api/reviews.ts`,
  `apps/web/src/features/reviews/ReviewsBlock.tsx` (+ test),
  `apps/web/src/features/seller/SellerNav.tsx`, `apps/web/src/app/App.tsx`;
- `docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `apps/web/README.md`;
- `docs/product/cabinets-v1-plan.md`, `docs/product/product-map-plan-v1.md`,
  `docs/history/dev_stages/README.md`, `docs/history/dev_stages/cabinets-v1-stage3.md`.

## 3. Решения

- **Контракт `listVisibleByProduct` заменён на `listVisibleWithReplies`** — внутренний порт:
  публичная выдача получает ответ одним запросом, без N+1 и без второго чтения ради среднего.
- **Ответ разрешён и на скрытый отзыв.** Бренд видит его в кабинете со статусом «скрыт
  модератором»; на витрине ответ появляется вместе с возвратом отзыва. Это честнее, чем
  блокировать ответ на скрытый отзыв, где покупатель всё равно ждёт реакции.
- **`upsert` вместо `POST`:** один ответ на отзыв (`@@unique([reviewId])`), повторный `PUT`
  меняет текст и `updatedAt`; удаление отзыва снимает ответ каскадом.
- **Отдельный формат курсора (`s1`)** — админский `v1` завязан на `updatedAt` (порядок
  модерации), кабинет сортирует по `createdAt`; общий кодек смешал бы два порядка.
- **«Мои отзывы» покупателя ответ бренда не показывают** (вне плана этапа): публичный блок
  ответа живёт на карточке товара, в кабинете покупателя его добавление — кандидат в следующий
  цикл.
- **Кабинет грузит последние 50 отзывов** без кнопок страниц: `?cursor=` и `nextCursor` в API
  есть, UI-пагинация не входила в план.

## 4. Проверки

Выполнено (зелёное):

- `npm run migrate:deploy -w art-shop-backend` — применились
  `20261227101500_user_addresses`, `20261227113000_user_collections`,
  `20261227120000_review_replies` (БД поднята: `docker start art_shop_pg`);
- `addresses.e2e-spec.ts` — 9 тестов; `me-collections.e2e-spec.ts` — 8 тестов;
  `seller-reviews.e2e-spec.ts` — 6 тестов (гость/покупатель, чужая мастерская, upsert ответа,
  публичный `sellerReply`, скрытый отзыв, пагинация и мусорный курсор);
- `npx tsc --noEmit`, `tsc -p tsconfig.test.json`, eslint и depcruise (API) — 0 ошибок;
- unit API: `src/modules/reviews` — 33 теста; web — `SellerReviewsPage` (4) и `ReviewsBlock`
  (включая два новых) зелёные.

## 5. Ограничения

- Публичная выдача отдаёт ответ только у видимых отзывов: скрытие отзыва скрывает и ответ —
  это осознанное поведение, но бренду стоит знать, что «ответ пропал» = «отзыв скрыт».
- Уведомлений о новых отзывах и ответах нет: этап 4 (in-app уведомления) впереди.
- «Мои отзывы» покупателя ответ бренда не показывают (см. §3).

## 6. Следующий шаг

Этап 4 — уведомления v1 (лента в приложении и настройки): `notifications`-схема, события
заказов/модерации/ответов, колокольчик в шапке, `/account/notifications`.

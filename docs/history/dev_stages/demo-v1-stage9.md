# Демо v1 — этап 9 (Отзывы)

**Статус:** закрыт · **Дата:** 24.12.2026 · **Основа:** `docs/product/demo-v1-plan.md`, раздел
«Этап 9. Отзывы». Коммиты: 8.1 — `e373733` (изоляция кэша сообщества), 9a/9b — `e41fd76`
(схема, `orders`, модуль `reviews`), 9c — этот (web, документация).

## Перед этапом — 8.1

- **Кэш избранного и подписок изолирован по пользователю** (коммит `e373733`): ключи
  `['favorites', userId]` / `['follows', userId]`, инвалидация по корню, кнопки дополнительно
  проверяют `session.data`. Раньше после выхода сердечки и «Вы подписаны» могли остаться от
  прежнего аккаунта. Тесты: `FavoriteButton.test.tsx` (+1), `FollowButton.test.tsx` (+1).
- **Долг `search:rebuild` был реальным**: сверка `ProductSearchDoc` с `catalog` показала 11
  расхождений по категории/бренду после переноса категорий этапа 6. Выполнен
  `npm run search:rebuild` (59 товаров, 59 задач), воркер догнал все векторы
  (`embeddings:status`: docs 59, vectors 59, DONE 59).

## Цель

Отзывы покупателей о товаре: отзыв доступен только после получения (`COMPLETED`) заказа, один
на пару автор + товар; скрытый модератором отзыв исчезает из выдачи и средней оценки, но
остаётся у автора с пометкой; правка автором статус не меняет.

## Что сделано — 9a/9b (API и данные, коммит `e41fd76`)

- **Схема и миграция `20261224130857_reviews`**: в `base.prisma` добавлена схема `reviews`;
  `reviews.prisma` — `ReviewStatus (VISIBLE|HIDDEN)`, `Review` (`productId`, `shopId`,
  `authorUserId`, `orderId`, `authorName`, `rating Int`, `text?`, `status`, `createdAt`,
  `updatedAt`; `@@unique([authorUserId, productId])`, `@@index([productId, status, createdAt])`) и
  `ReviewModerationEvent` (cascade, `@@index([reviewId, createdAt])`, `internalReason?`,
  `publicMessage?`). В миграцию вручную добавлен `CHECK ("rating" BETWEEN 1 AND 5)`; SQL — только
  `CREATE`, без `DROP`; `migrate:deploy` и `prisma:generate` — ок.
- **`orders`**: `OrderRepository.findCompletedPurchase(buyerUserId, productId)` (Prisma:
  `status = COMPLETED`, `items.some.productId`, `completedAt DESC NULLS LAST`, затем
  `createdAt DESC`, select `id, shopId`), метод-делегат `OrderService.findCompletedPurchase`,
  экспорт типа `CompletedPurchase` из `orders/index.ts`.
- **Модуль `reviews`** (domain/application/infrastructure/presentation, импорт `CatalogModule`,
  `OrdersModule`, `UsersModule`), регистрация в `app.module.ts`:
  - `GET /api/products/:productId/reviews` → `{ items, count, average }`: только `VISIBLE`,
    `createdAt DESC`, `average` — один знак после запятой или `null`; публичный отзыв без
    `authorUserId`/`orderId`/`shopId`/`status`; товар проверяется через
    `CatalogService.getListItemsByIds` (`404 PRODUCT_NOT_FOUND`);
  - `GET /api/products/:productId/reviews/eligibility` — `OptionalAuthGuard`: гость получает
    `200 { canReview: false, review: null }` без `401`; для вошедшего — `canReview` по
    `findCompletedPurchase` и свой отзыв (включая `HIDDEN`) для предзаполнения формы;
  - `PUT /api/products/:productId/reviews` — вход; `{ rating: 1..5, text?: string|null ≤ 2000 }`;
    без полученного заказа — `403 PURCHASE_REQUIRED`; `authorName` — снимок первой буквы
    `displayName` заглавной + точка (`anna…` → `A.`); `upsert` по `(authorUserId, productId)`,
    повтор обновляет запись и сохраняет `HIDDEN`;
  - `POST /api/admin/reviews/:id/hide|restore` — `ADMIN`/`MODERATOR`; `internalReason`
    обязателен (`422 MODERATION_REASON_REQUIRED`), `publicMessage` необязателен и пишется в
    событие; неизвестный отзыв — `404 REVIEW_NOT_FOUND`; статус и событие — одной транзакцией;
  - `test/global-setup.ts` дополнен таблицами `reviews` (пункт этапа 10 закрыт заранее).
- **Тесты**: `review.service.spec.ts` (15: имя автора, средняя оценка без скрытых, 404
  скрытого товара, гость/без покупки/после покупки в `eligibility`, `PURCHASE_REQUIRED`,
  снимок имени, сохранение `HIDDEN`, `hide`/`restore` с причиной и без), `reviews.e2e-spec.ts`
  (4: гость и запрет до `COMPLETED`, создание/обновление и публичный контракт, второй
  покупатель + скрытие/возврат и средняя, валидация и скрытый товар).
- **Итог 9a/9b**: unit 46 файлов / 312 тестов, e2e + integration 24 файла / 155 тестов;
  `api:build` — код 0.

## Что сделано — 9c (web, документация)

- **Клиент**: `api/reviews.ts` (`listReviews`, `getReviewEligibility`, `upsertReview`,
  `hideReview`) + типы `Review`, `OwnReview`, `ReviewList`, `ReviewEligibility`,
  `UpsertReviewInput`, `ReviewModerationInput`.
- **Запросы**: `features/reviews/queries.ts` — `reviewsRoot`, `reviewEligibilityRoot`,
  ключ `eligibility` с `userId` (гость — `guest`), `useReviews`, `useReviewEligibility`,
  `useUpsertReview`, `useHideReview` с инвалидацией обоих корней.
- **`ReviewsBlock`** на `ProductPage` (после основной сетки, до «Похожих товаров»):
  средняя оценка (`4,5 из 5 · 2 отзыва`), список видимых отзывов (имя-снимок, звёзды, дата,
  текст), пустое состояние и ошибки; форма оценки 1–5 и текста ≤ 2000 для `canReview`,
  предзаполнение своим отзывом, пометка «Отзыв скрыт модератором…»; для `ADMIN`/`MODERATOR` —
  кнопка «Скрыть» с inline-формой обязательной причины и необязательного сообщения автору.
- **Тесты web**: `ReviewsBlock.test.tsx` (6: список и средняя для гостя, пусто, отправка
  формы, предзаполнение скрытым, скрытие модератором, отсутствие кнопки у покупателя);
  мок `api/reviews` добавлен в `ProductPage.test.tsx`. `web:check` — 32 файла / 102 теста;
  `web:build` — код 0.
- **Документация**: `docs/API.md` (раздел «Отзывы», коды `PURCHASE_REQUIRED`,
  `REVIEW_NOT_FOUND`), `docs/ARCHITECTURE.md` (модуль `reviews`, зависимости, механика),
  `docs/DATA-MODEL.md` (13 схем, `reviews`, `ReviewStatus`), `apps/web/README.md`, этот отчёт,
  индекс этапов и статусы плана. Seed отзывов не добавляет: у `demo.buyer` нет завершённых
  заказов, первый отзыв — в ручном сценарии этапа 10.

## Проверки

| Прогон | Результат |
|---|---|
| миграция `reviews` | применена в dev и test БД; SQL без `DROP`, CHECK на `rating` |
| `api:check` | unit 46 файлов / 312 тестов; e2e + integration 24 файла / 155 тестов |
| `api:build` | код 0 |
| `web:check` | 32 файла / 102 теста |
| `web:build` | код 0 |
| `search:rebuild` (8.1) | 59 товаров / 59 задач; `embeddings:status`: docs 59, vectors 59, DONE 59 |
| `GET /api/products/:id/reviews` | пустой список `{ items: [], count: 0, average: null }`; скрытый товар — `404` |
| `GET .../reviews/eligibility` | гость `200 { canReview: false, review: null }`; после `COMPLETED` — `true` |

## Замечания

- **API перезапущен** на порту 3100 со свежей сборкой; web dev-сервер не поднимал — ручная
  браузерная проверка этапов 8.1 и 9 не выполнялась, поведение закрыто тестами и сборкой.
- **Повторный `hide`/`restore`** не ошибка: статус выставляется заново, событие пишется
  повторно (как у модерации товаров); в UI кнопка скрытия одна и после скрытия отзыв исчезает
  из публичного списка.
- **Средняя оценка** округляется до одного знака (`Math.round(x * 10) / 10`), при отсутствии
  видимых отзывов — `null`; пагинации отзывов в демо нет (список ограничен числом покупателей).
- **Отзыв на скрытый товар**: все маршруты отзывов отвечают `404 PRODUCT_NOT_FOUND`, включая
  `PUT`; ранее написанный отзыв возвращается в выдачу вместе с товаром после `restore`.
- **Свой скрытый отзыв** автор видит в `eligibility` (статус `HIDDEN`) и может править, но
  правка не возвращает его в публичную выдачу — это закреплено e2e.

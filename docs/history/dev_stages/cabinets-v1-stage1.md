# «Кабинеты v1» · Этап 1 — каркас личного кабинета покупателя и «Мои отзывы»

**Дата:** 2026-12-25. **Статус:** закрыт по коду и автоматике. **План:** [`docs/product/cabinets-v1-plan.md`](../../product/cabinets-v1-plan.md).

## Что сделано

1. **API: `GET /api/me/reviews`** (только вошедший, `AuthGuard`).
   - `reviews/domain/review.repository.ts` — новый метод
     `listByAuthor(authorUserId, limit)` (порядок `updatedAt DESC, id DESC`, лимит передаёт сервис);
   - `reviews/infrastructure/prisma-review.repository.ts` — реализация на Prisma;
   - `reviews/application/review.service.ts` — `listMine(userId)` и тип `OwnReviewListItem`:
     товар и бренд берутся публичными портами `CatalogService.getListItemsByIds` и
     `ShopsService.getShopsByIds`, у скрытого товара `productTitle` и `productSlug` — `null`,
     `authorUserId` и `orderId` не отдаются; лимит 100 записей;
   - `reviews/presentation/me-reviews.controller.ts` — `@Controller('me')`, `@Get('reviews')`;
     зарегистрирован в `reviews.module.ts`; тип экспортирован через `reviews/index.ts`.
2. **Web: каркас `/account`** (`apps/web/src/features/account/`).
   - `AccountLayout.tsx` — вкладки «Профиль», «Заказы», «Избранное», «Бренды», «Отзывы» и
     `<Outlet />`; для роли `SELLER` — ссылка «Кабинет бренда →»;
   - `AccountIndexPage.tsx` — `/account` перенаправляет на `/account/profile`;
   - `AccountProfilePage.tsx` — перенесён из `profile/ProfilePage.tsx`, без `AccountNav`;
   - `AccountOrdersPage.tsx` — перенесён из `orders/OrderListPage.tsx`, заказы разделены на
     «Текущие» (`PENDING_PAYMENT`, `PAID`, `SHIPPED`) и «Завершённые» (`COMPLETED`, `CANCELLED`,
     `REFUNDED` — архив); пустые разделы не показываются;
   - `AccountFavoritesPage.tsx` и `AccountBrandsPage.tsx` — перенесены из `community/`
     (`FavoritesPage`, `FollowingPage`); заголовок второго — «Любимые бренды»;
   - `AccountReviewsPage.tsx` — свои отзывы: ссылка на карточку товара, звёзды, дата, пометка
     «Скрыт модератором», «Товар скрыт или удалён» при `productTitle: null`, пустое состояние;
   - `api/reviews.ts` — `listMyReviews()`; `api/types.ts` — тип `OwnReviewListItem`.
3. **Маршруты и навигация.**
   - `app/App.tsx`: группа `/account` под `RequireAuth` с `AccountLayout` и вложенными
     страницами; старые `/profile`, `/orders`, `/favorites`, `/following` — `<Navigate replace>`
     на `/account/*`; `/orders/:id` остался отдельной страницей;
   - `app/AppLayout.tsx`: иконка пользователя, ссылки подвала «Заказы» и «Профиль» ведут в `/account/*`;
   - `features/orders/OrderPage.tsx` и `CheckoutPage.tsx`: ссылки «← Мои заказы» и возврат после
     checkout без заказов — на `/account/orders`;
   - удалены `features/profile/AccountNav.tsx`, `ProfilePage.tsx` (+ тест),
     `features/orders/OrderListPage.tsx`, `features/community/FavoritesPage.tsx`,
     `FollowingPage.tsx` (+ тесты) — их заменили страницы `features/account/*`.
4. **Тесты.**
   - API unit: `review.service.spec.ts` — +3 теста `listMine` (порты и форма элемента, скрытый
     товар, пустой список без обращения к портам);
   - API e2e: `reviews.e2e-spec.ts` — новый тест «мои отзывы: гость 401, покупатель видит только
     свои записи»; в тесте модерации — проверка, что скрытый отзыв виден автору в
     `/api/me/reviews` со статусом `HIDDEN`; в тесте скрытия товара — `productTitle: null`;
   - web: новые `AccountLayout.test.tsx` (2), `AccountIndexPage.test.tsx` (1),
     `AccountOrdersPage.test.tsx` (4), `AccountReviewsPage.test.tsx` (4); перенесённые
     `AccountProfilePage.test.tsx`, `AccountFavoritesPage.test.tsx`, `AccountBrandsPage.test.tsx`
     обновлены под новые маршруты и заголовки.
5. **Документация:** `docs/API.md` (маршрут и форма элемента в разделе «Отзывы»),
   `apps/web/README.md` (маршруты `/account/*`, редиректы, эталоны заголовков, «Чего в UI пока нет»),
   `docs/DEMO.md` (сценарий 4.3–4.4 и чек-лист 4.8 — вкладки кабинета, отзыв в `/account/reviews`),
   `README.md` (история и возможности покупателя),
   уточнения в `docs/product/cabinets-v1-plan.md` (см. «Решения»).

## Файлы

Созданы:
- `apps/api/src/modules/reviews/presentation/me-reviews.controller.ts`
- `apps/web/src/features/account/AccountLayout.tsx` (+ `AccountLayout.test.tsx`)
- `apps/web/src/features/account/AccountIndexPage.tsx` (+ `AccountIndexPage.test.tsx`)
- `apps/web/src/features/account/AccountProfilePage.tsx` (+ `AccountProfilePage.test.tsx`)
- `apps/web/src/features/account/AccountOrdersPage.tsx` (+ `AccountOrdersPage.test.tsx`)
- `apps/web/src/features/account/AccountFavoritesPage.tsx` (+ `AccountFavoritesPage.test.tsx`)
- `apps/web/src/features/account/AccountBrandsPage.tsx` (+ `AccountBrandsPage.test.tsx`)
- `apps/web/src/features/account/AccountReviewsPage.tsx` (+ `AccountReviewsPage.test.tsx`)
- `docs/history/dev_stages/cabinets-v1-stage1.md` (этот отчёт)

Изменены:
- `apps/api/src/modules/reviews/domain/review.repository.ts`,
  `infrastructure/prisma-review.repository.ts`, `application/review.service.ts`,
  `application/review.service.spec.ts`, `reviews.module.ts`, `index.ts`
- `apps/api/test/e2e/reviews.e2e-spec.ts`
- `apps/web/src/api/reviews.ts`, `apps/web/src/api/types.ts`
- `apps/web/src/app/App.tsx`, `apps/web/src/app/AppLayout.tsx`
- `apps/web/src/features/orders/OrderPage.tsx`, `CheckoutPage.tsx`
- `docs/API.md`, `apps/web/README.md`, `docs/product/cabinets-v1-plan.md`,
  `docs/history/dev_stages/README.md`

Удалены (перенесены в `features/account/`):
- `apps/web/src/features/profile/AccountNav.tsx`, `ProfilePage.tsx`, `ProfilePage.test.tsx`
- `apps/web/src/features/orders/OrderListPage.tsx`
- `apps/web/src/features/community/FavoritesPage.tsx`, `FavoritesPage.test.tsx`,
  `FollowingPage.tsx`, `FollowingPage.test.tsx`

## Решения

Сверх плана — только уточнения формы и имён, внесённые в план:

- в элемент `OwnReviewListItem` добавлен `shopSlug`: без него витрина не строит ссылку
  `/shops/:shopSlug/products/:productSlug` (в плане форма была без него);
- `listByAuthor` принимает `limit` параметром (лимит 100 задан константой сервиса);
- в архив «Завершённых» включён `REFUNDED`: статус пока недостижим, но если появится, заказ не
  должен пропадать из списка; отдельного раздела «Возвраты» нет (как и требовал план);
- `AccountLayout` не рисует собственный заголовок: у каждой страницы свой `label-micro` + `h1`;
- заголовок страницы подписок изменён на «Любимые бренды» (вкладка — «Бренды»), пустое
  состояние — «Вы пока не подписались ни на один бренд»;
- ссылки возврата в заказе и после checkout без заказов переведены на `/account/orders`;
- карточка заказа остаётся отдельной страницей (`/orders/:id`) без вкладок кабинета.

## Проверки

- `npm run api:check` — зелёный (exit code 0): `eslint`, `depcruise`, `tsc` (оба tsconfig),
  unit — **55 файлов / 379 тестов**, e2e + integration — **28 файлов / 181 тест**;
- `npm run web:check` — зелёный: `eslint`, `tsc` (оба tsconfig), vitest — **47 файлов / 176 тестов**;
- точечно: `npm run test:unit -w art-shop-backend -- src/modules/reviews` — 2 файла / 25 тестов;
  `npm run test:e2e -w art-shop-backend -- test/e2e/reviews.e2e-spec.ts` — 1 файл / 6 тестов;
- после правок по итогам аудита (e2e-проверка скрытого отзыва в `/api/me/reviews`, актуализация
  доков) — повторный `npm run api:check`: exit code 0 (unit 55 файлов, e2e + integration
  28 файлов / 181 тест), точечный `reviews.e2e-spec.ts` — 6/6;
- `npm run typecheck` — зелёный (api + web);
- отдельный baseline `npm run check:all` до правок не запускался: его состав полностью покрыт
  прогонами `api:check` + `web:check` после изменений; перед этапом 2 состояние зелёное.

## Ограничения и риски

- список своих отзывов без пагинации (до 100 записей) — при большем объёме понадобится курсор;
- раздел «Возвраты» в заказах не создавался: `REFUNDED` не достигается, деньги вне цикла;
- ручной браузерный прогон вкладок `/account/*` и редиректов старых путей (включая 375 px)
  остаётся за владельцем: сценарий 4.3–4.4 и чек-лист 4.8 в `docs/DEMO.md` дополнены;
- вкладки «Адреса», «Коллекции» и «Уведомления» появятся в этапах 2–4.

## Следующий шаг

Этап 2 — «Адреса доставки покупателя» (`docs/product/cabinets-v1-plan.md`, раздел «Этап 2»).


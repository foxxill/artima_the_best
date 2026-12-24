# Демо v1 — этап 8 (Избранное и подписки)

**Статус:** закрыт · **Дата:** 24.12.2026 · **Основа:** `docs/product/demo-v1-plan.md`, раздел
«Этап 8. Избранное и подписки». Коммиты: 8a — `0f6b705` (схема и API), 8b — этот (web, seed,
документация).

## Цель

Личные списки покупателя: сердечко на плитке и странице товара («Избранное»), подписка на
бренд с лентой его новинок («Подписки»). Гость при клике уходит на вход, чужие списки
недоступны, скрытые товары и бренды исчезают из ответов.

## Что сделано — 8a (API и данные, коммит `0f6b705`)

- **Схема и миграция `20261224124524_community`**: в `base.prisma` добавлена схема `community`;
  `community.prisma` — `Favorite` (`@@id([userId, productId])`, `@@index([userId, createdAt])`) и
  `BrandFollow` (`@@id([userId, shopId])`, `@@index([userId, createdAt])`, `@@index([shopId])`).
  Межмодульные ссылки без FK (`userId` — `identity`, `productId` — `catalog`, `shopId` — `shops`).
  SQL — только `CREATE`, без `DROP`; `migrate:deploy`, `prisma:generate`, `prisma:validate` — ок.
- **`catalog`**: `ProductRepository.listNewestPublishedByShopIds(shopIds, limit)` — raw SQL с
  условиями видимости `listPublished` (`PUBLISHED`, `!isHidden`, `moderationHiddenAt IS NULL`,
  `publishedAt IS NOT NULL`), `ORDER BY publishedAt DESC, id DESC LIMIT`;
  `CatalogService.listNewestByShops(shopIds, limit)` схлопывает дубли, отбрасывает пустой вход и
  лимит ≤ 0, маппит через `toListItems` (скрытые бренды отбрасываются и здесь).
- **Модуль `community`** (domain/application/infrastructure/presentation, импорт `CatalogModule`
  и `ShopsModule`), контроллер `MeCommunityController` (`@Controller('me')`, `AuthGuard`):
  - `GET /api/me/favorites` — `ProductListItem[]` в порядке `createdAt DESC` (только видимые);
  - `PUT|DELETE /api/me/favorites/:productId` — `204`, идемпотентно (`createMany skipDuplicates`,
    `deleteMany`); `PUT` невидимого/несуществующего товара — `404 PRODUCT_NOT_FOUND`;
  - `GET /api/me/follows` — `{ shops: PublicShop[], newProducts: ProductListItem[] }`: бренды
    в порядке подписки, `newProducts` — до 24 новинок (`FOLLOWS_FEED_LIMIT`); бренды
    фильтруются по `ACTIVE && !isHidden`, наружу отдаются через `toPublicShop`;
  - `PUT|DELETE /api/me/follows/:shopId` — `204`, идемпотентно; `PUT` невидимого бренда —
    `404 SHOP_NOT_FOUND`; `userId` берётся только из `principal`.
- `app.module.ts`, `community/index.ts`, `test/global-setup.ts` (`TRUNCATE` + `community` таблицы).
- **Тесты**: `community.service.spec.ts` (11: порядок и пустые входы, 404 для скрытого
  товара/бренда, фильтр брендов и ленты, отсутствие SQL при пустых списках),
  `catalog.service.spec.ts` (+2: `listNewestByShops`), `community.e2e-spec.ts` (4: 401 для
  гостя, идемпотентность и приватность избранного, подписки и публичный контракт `PublicShop`,
  скрытый товар и приостановленный бренд).
- **Итог 8a**: `api:check` — unit 45 файлов / 297 тестов, e2e+integration 23 файла / 151 тест;
  `api:build` — код 0.

## Что сделано — 8b (web, seed, документация)

- **Клиент**: `api/community.ts` (`listFavorites`, `addFavorite`, `removeFavorite`, `getFollows`,
  `followShop`, `unfollowShop`) + тип `FollowsView` в `api/types.ts`.
- **Запросы**: `features/community/queries.ts` — `favoritesKey`, `followsKey`, `useFavorites`
  и `useFollows` (включены только при `session.data != null`, `staleTime` 60 с),
  `useFavoriteIds()`, `useToggleFavorite()`, `useToggleFollow()` с инвалидацией кэша.
- **Кнопки**: `FavoriteButton` (иконка `HeartIcon` в `ui/icons.tsx`, `aria-pressed`, гость →
  `/login` с `from`, режим `withLabel` для страницы товара) и `FollowButton` («Подписаться» /
  «Вы подписаны»).
- **Витрина**: `ProductTile` — `li` стал `relative`, сердечко сосед `<Link>` с
  `absolute right-2 top-2 z-10`; `ProductPage` — сердечко с подписью рядом с заголовком;
  `ShopPage` — `FollowButton` в шапке бренда.
- **Страницы**: `/favorites` (`FavoritesPage`: сетка `ProductGrid` или пустое состояние) и
  `/following` (`FollowingPage`: бренды с отпиской + «Новинки брендов»); обе под `RequireAuth`,
  маршруты в `App.tsx`, ссылки «Избранное» и «Подписки» в `AccountNav`.
- **Тесты web**: `FavoriteButton.test.tsx` (3), `FollowButton.test.tsx` (3),
  `FavoritesPage.test.tsx` (3), `FollowingPage.test.tsx` (3); мок `api/community` добавлен в
  `ProductGrid.test.tsx`, `CatalogPage.test.tsx`, `HomePage.test.tsx`,
  `RecommendationsBlock.test.tsx`, `ProductPage.test.tsx`. `web:check` — 31 файл / 94 теста;
  `web:build` — код 0.
- **Seed**: `DEMO_FAVORITES_LIMIT = 6`, `DEMO_FOLLOWS = ['shum-i-bukvy', 'keramika-u-morya']`,
  `ensureCommunity`: вход `demo.buyer@example.com`, по одному товару каждого демо-бренда из
  свежей витрины (`GET /api/products?sort=new`, только бренды из `SHOPS`), недостающие
  `PUT /api/me/favorites/:id`, подписки — `PUT /api/me/follows/:id`. Прогон: `demo.buyer: 6
  товаров в избранном, подписки: shum-i-bukvy, keramika-u-morya`; повтор — «избранное и
  подписки demo.buyer уже есть».
- **Документация**: `docs/API.md` (раздел «Избранное и подписки»), `docs/ARCHITECTURE.md`
  (модуль `community`, зависимости `community → catalog, shops`, механика в §5),
  `docs/DATA-MODEL.md` (12 схем, `community`, раздел «Избранное и подписки»),
  `apps/web/README.md` (маршруты, плитка с сердечком, обновлённые «чего нет» и тесты), этот
  отчёт, индекс этапов и статусы плана.

## Проверки

| Прогон | Результат |
|---|---|
| миграция `community` | применена в dev и test БД; SQL без `DROP` |
| `api:check` | unit 45 файлов / 297 тестов; e2e + integration 23 файла / 151 тест |
| `api:build` | код 0 |
| `web:check` | 31 файл / 94 теста |
| `web:build` | код 0 |
| `npm run seed:demo` ×3 (API на 3100) | 6 товаров и 2 подписки у `demo.buyer`; повторы — «уже есть» |
| `GET /api/me/favorites` под `demo.buyer` | 6 товаров, по одному от 6 демо-брендов |
| `GET /api/me/follows` под `demo.buyer` | 2 бренда (`keramika-u-morya`, `shum-i-bukvy`), 18 новинок, без `ownerUserId`/контактов |
| `GET /api/me/favorites` без входа | `401` |

## Замечания

- **API перезапущен** на порту 3100 со свежей сборкой (`dist/main.js`), `/favorites` и
  `/following` готовы к ручному просмотру; web dev-сервер не поднимал — поведение закрыто
  тестами и сборкой.
- **Живые данные**: в dev-БД 59 товаров (один — ручной артефакт прошлых этапов); seed выбирает
  избранное только среди брендов из `SHOPS`, поэтому посторонние товары в демо-список не
  попадают. Повторный seed не удаляет лишние избранные — ручные правки покупателя сохраняются.
- **Лента подписок** ограничена 24 новинками на все бренды сразу (`FOLLOWS_FEED_LIMIT` в
  `community`); при подписке на много брендов лента не пагинируется — для демо достаточно.
- **Сердечки в плитках** используют общий кэш `['favorites']`: при входе это один
  `GET /api/me/favorites` на витрину, гость запросов не делает; после `PUT`/`DELETE` кэш
  инвалидируется, поэтому состояние сердечек согласовано между плиткой, страницей товара и
  `/favorites`.

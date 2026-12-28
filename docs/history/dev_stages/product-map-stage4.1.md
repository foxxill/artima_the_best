# Программа продуктовой карты · цикл 4 · этап 4.1: URL-каркас и системные состояния

**Дата:** 2026-12-28.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.6.1.
**Статус:** закрыт — витрина перешла на публичные адреса `D-07` (`/c/…`, `/p/…`, `/b/…`, `/tag/…`,
`/search`, `/new`), старые адреса живут алиасами с клиентскими каноническими редиректами;
системные состояния (`SYS-01…SYS-08`) собраны в один компонент; ни одна ссылка из sitemap
не ведёт в 404 без осмысленной страницы.

## 1. Что сделано

### 1.1 API

- `CatalogService.getProductById(productId)` — карточка по id: общий с `getProduct` шаг сборки
  вынесен в `buildCard` (видимость товара → `410 PRODUCT_GONE` с `details`, категория и
  скрытая ветка → `404 PRODUCT_NOT_FOUND`, характеристики, availability). Витринные правила
  бренда не дублируются: бренд товара находится по `shops.getShopsByIds`, затем проверяется
  `shops.getShopBySlug(shop.slug)` — как у `GET /api/shops/:slug` (скрытый/неопубликованный
  бренд → `404`, приостановленный → `410 SHOP_SUSPENDED`).
- `GET /api/products/:id` (`OptionalAuthGuard`) — публичная карточка по id для адреса
  `/p/{slug}-{id}`: то же тело, что у `GET /api/shops/:shopSlug/products/:slug` (маппинг ответа
  контроллера вынесен в `respond`), просмотр вошедшим не-владельцем пишется в сигналы
  рекомендаций (`VIEW`).
- `404 CATEGORY_NOT_FOUND` для неизвестной категории уже отдаёт листинг с этапа 1.3 (e2e
  `catalog.e2e-spec.ts`); новых кодов ошибок нет. Миграций нет: схема не менялась.

### 1.2 Web: адреса и редиректы

- `app/paths.ts` — единственный источник публичных адресов: `categoriesPath`, `categoryPath`,
  `subcategoryPath`, `tagPath`, `searchPath`, `productPath`, `productSimilarPath`, `brandPath`,
  `brandTermsPath`, `archivePath`; `legacyCatalogTarget(search)` — карта старого `/catalog`
  (поиск → `/search?q=`, категория → `/c/{slug}` с сохранением `sort/minRub/maxRub/inStock`,
  одна метка → `/tag/{tag}`, остальное → `/new`); `categoryPathFromMaterialized(path)` —
  адрес категории из `category.path` карточки.
- `lib/slugId.ts` — общий разбор `{slug}-{id}` (UUID в хвосте); `features/archive/archiveId.ts`
  переведён на него.
- `app/LegacyRedirects.tsx` — `LegacyCatalogRedirect` (`/catalog` → канонический адрес) и
  `LegacyShopRedirect` (`/shops/:shopSlug` → `/b/{brand}`); `HomePage` для `/?category=…`,
  `/?q=…` использует тот же `legacyCatalogTarget`. Старый адрес товара
  `/shops/:shopSlug/products/:productSlug` открывает `ProductPage` и после загрузки заменяет
  адрес на `/p/{slug}-{id}` (серверный `301` невозможен: старый адрес не содержит id товара).
- `ProductPage` переведён на `/p/{slug}-{id}`: id в хвосте адреса (`parseSlugId`), карточка
  запрашивается через `getProductCardById`, чужой slug в адресе заменяется каноническим;
  адрес без id — системная 404. Адрес-алиас со slug бренда работает через `useProductCard`.
- `ShopPage` переведён на `/b/{brand}`; добавлены хлебные крошки и ссылка «Условия бренда».
- `CatalogPage` стал листингом раздела (`category`, `tag`, `title`, `showTagChips`): поиск
  вынесен в `SearchPage`, рейл разделов уводит на `/c/{slug}` (а не в query), фильтры и метки
  остались в query — ссылка воспроизводима.
- Все ссылки витрины переведены на helpers `paths.ts`: плитка товара, главная (hero, плитки
  категорий, «Все категории», новинки), витрина бренда и бренды, архив, карточка (крошки, бренд,
  теги → `/tag/…`, «Все похожие →»), корзина, checkout, кабинет покупателя, кабинет бренда,
  Brand 360 в админке; в шапке раздел «Каталог» ведёт на `/categories`, поиск — на `/search?q=`.

### 1.3 Web: новые страницы

- `CategoryPage` (`/c/:category`, `/c/:category/:sub`): категория ищется в дереве, канонический
  адрес всегда с корнем в первом сегменте (`/c/{root}[/{slug}]`), иначе редирект с сохранением
  query; неизвестная категория — системный экран 404; хлебные крошки.
- `CategoriesIndexPage` (`/categories`, `PUB-02`): корни карты и ссылки подкатегорий.
- `TagPage` (`/tag/:tag`): листинг по метке, чипы меток скрыты.
- `SearchPage` (`/search?q=`): выдача поиска по смыслу, плашка `degraded`, пустой `q` — подсказка.
- `/new` — `CatalogPage` с заголовком «Новинки» (`sort=new`); фильтр 30 дней и `GET /api/new` —
  этап 4.5.
- `SimilarPage` (`/p/:slug-{id}/similar`, `AI-04`): исходный товар и похожие, канонический адрес.
- `BrandTermsPage` (`/b/{brand}/terms`, `PUB-11`): доставка, самовывоз, возврат, производство из
  профиля бренда; `404 SHOP_NOT_FOUND` — системная 404, `410 SHOP_SUSPENDED` — `SYS-10`.
- `StatusPage` (`/status`, `HLP-11`): обслуживание и его сообщение из `GET /api/system/status`.
- `features/static/SectionPage` + `sections.ts` + `StaticPages` — информационные разделы sitemap:
  `/about`, `/how-we-curate`, `/ai`, `/for-brands`, `/for-brands/terms`, `/for-brands/apply`
  (ссылка в кабинет/регистрацию зависит от сессии), `/help/*`, `/legal/*`, `/report`,
  `/report/ip`, `/track`, `/new-brands`. Тексты описывают только работающие сейчас вещи,
  будущие части перечислены в сноске с этапом.

### 1.4 Web: системные состояния и общие компоненты

- `ui/SystemPage` — системный экран для кодов `403`, `404`, `410`, `429`, `500`, `503`, `offline`
  (заголовок, описание, действия, `aria-labelledby`); `systemCodeFor(error)` подбирает код по
  ответу API (`0` → `offline`, `403/404/410/429/503`, `5xx` → `500`, прочее → `500`).
- `features/system/SystemErrorPage` — полностраничная ошибка с кнопкой «Повторить» (листинг,
  поиск, витрина, условия бренда, похожие); локальные ошибки форм по-прежнему `ErrorBox`.
- `NotFoundPage` (`SYS-01`) и `MaintenancePage` (`SYS-06`) переведены на `SystemPage`;
  `RequireRole` при нехватке роли показывает `ForbiddenPage` (`SYS-03`, 403) вместо возврата на
  главную; `ProductUnavailable` (`SYS-02`) сохранил свой макет с похожими.
- `ui/SkipLink` (`NAV-09`, вынесен из `AppLayout`), `ui/Breadcrumbs` (`NAV-07`, `aria-current` у
  текущей страницы; на PDP, витрине бренда, категории, метке, поиске, архиве, условиях бренда),
  `ui/CookieConsent` (`NAV-06`: необходимые cookies всегда, аналитика только по согласию, выбор в
  `localStorage` `artima.cookieConsent`, «Принять все» / «Только необходимые» / «Настроить» со
  ссылкой на `/legal/cookies`), `ui/OfflineNotice` (`SYS-07`: плашка в шапке по событиям
  `online`/`offline` с кнопкой «Повторить»).
- `AppLayout`: `SkipLink`, `OfflineNotice`, `CookieConsent`, ссылки шапки и подвала на новые
  адреса (в подвале — О ARTIMA, Как мы отбираем, Для брендов, Помощь, Правовое, Статус, Новинки).

## 2. Файлы

Созданы:

- `apps/api/test/e2e/catalog-card-by-id.e2e-spec.ts`;
- `apps/web/src/app/paths.ts` (+ `paths.test.ts`), `app/LegacyRedirects.tsx` (+ `.test.tsx`),
  `lib/slugId.ts` (+ `.test.ts`);
- `apps/web/src/ui/SystemPage.tsx` (+ `.test.tsx`), `ui/SkipLink.tsx`, `ui/Breadcrumbs.tsx`
  (+ `.test.tsx`), `ui/CookieConsent.tsx` (+ `.test.tsx`), `ui/OfflineNotice.tsx`;
- `apps/web/src/features/system/SystemErrorPage.tsx`, `features/system/StatusPage.tsx`,
  `features/system/ForbiddenPage.tsx`;
- `apps/web/src/features/catalog/CategoryPage.tsx` (+ `.test.tsx`),
  `features/catalog/CategoriesIndexPage.tsx`, `features/catalog/TagPage.tsx`;
- `apps/web/src/features/search/SearchPage.tsx` (+ `.test.tsx`);
- `apps/web/src/features/product/useProductCard.ts`, `features/product/ProductCardError.tsx`,
  `features/product/SimilarPage.tsx`;
- `apps/web/src/features/static/SectionPage.tsx`, `features/static/sections.ts`,
  `features/static/StaticPages.tsx`;
- `apps/web/src/features/shop/BrandTermsPage.tsx` (+ `.test.tsx`);
- `docs/history/dev_stages/product-map-stage4.1.md` (этот отчёт).

Изменены: `apps/api/src/modules/catalog/application/catalog.service.ts` (+ `.spec.ts`),
`catalog/presentation/catalog.controller.ts`; `apps/web/src/app/App.tsx`, `app/AppLayout.tsx`,
`app/RequireRole.tsx`, `api/catalog.ts`, `features/catalog/CatalogPage.tsx` (+ `.test.tsx`),
`features/catalog/ProductTile.tsx`, `features/home/HomePage.tsx` (+ `.test.tsx`),
`features/home/Hero.tsx`, `features/home/CategoryStrip.tsx`, `features/home/FeaturedProducts.tsx`,
`features/product/ProductPage.tsx` (+ `.test.tsx`), `features/product/ProductUnavailable.tsx`,
`features/archive/ArchivePage.tsx` (+ `.test.tsx`), `features/archive/archiveId.ts`,
`features/shop/ShopPage.tsx` (+ `.test.tsx`), `features/shop/SuspendedShop.tsx`,
`features/shop/BrandsPage.tsx` (+ `.test.tsx`), `features/not-found/NotFoundPage.tsx`,
`features/system/MaintenancePage.tsx`, `features/auth/LoginPage.tsx`, `features/auth/RegisterPage.tsx`,
`features/cart/CartPage.tsx`, `features/orders/CheckoutPage.tsx`,
`features/account/AccountBrandsPage.tsx` (+ `.test.tsx`), `AccountFavoritesPage.tsx` (+ `.test.tsx`),
`AccountOrdersPage.tsx` (+ `.test.tsx`), `AccountReviewsPage.tsx` (+ `.test.tsx`),
`AccountProfilePage.tsx`, `CollectionDetailPage.tsx`, `CollectionsPage.tsx`,
`features/seller/SellerNav.tsx`, `SellerPage.tsx`, `SellerProducts.tsx` (+ `.test.tsx`),
`features/admin/Brand360Page.tsx`, `features/catalog/ProductGrid.test.tsx`,
`features/selects/CollectionPage.test.tsx`;
документация: `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/TESTING.md`, `docs/DEMO.md`,
`docs/STATUS.md`, `docs/decisions/0009-marketplace-legal-and-money-model.md` (строка `D-07`),
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`,
`apps/web/README.md`.

## 3. Решения

- **Новые адреса — основные, старые — алиасы (`D-07`).** Формально решение владельца остаётся
  открытым; этап реализовал план «новые URL + 301 со старых». Серверного `301` нет: старый адрес
  товара не содержит id, поэтому `/catalog`, `/shops/:slug` и
  `/shops/:shopSlug/products/:productSlug` отдают SPA, и она заменяет адрес каноническим
  (`replace`). Прод-прокси по-прежнему отдаёт `index.html` на любой путь (`DEPLOYMENT.md` §5).
- **Карточка по id, а не «товар + бренд» в адресе.** `/p/{slug}-{id}` не несёт slug бренда,
  поэтому добавлен `GET /api/products/:id`. Витринные правила бренда не копируются: id → бренд →
  `getShopBySlug` (единственное место с `410 SHOP_SUSPENDED` и скрытием). Ответ и `VIEW`
  совпадают с адресом по slug бренда — доказано e2e-сравнением тел.
- **Канонический адрес категории — всегда с корнем.** `/c/{root}` и `/c/{root}/{slug}`; slug
  подкатегории без корня и лишний сегмент лечатся редиректом из `CategoryPage`, а не 404 —
  старые внешние ссылки на подкатегории не ломаются.
- **Метка — адрес страницы `/tag/{tag}`, фильтры — query.** Метка на PDP ведёт на `/tag/…`;
  чипы меток на странице метки скрыты, чтобы заголовок и выбранная метка не дублировались.
- **`/catalog` без параметров уходит в `/new`, а не в `/categories`.** Старый каталог показывал
  все товары по свежести — это поведение «Новинок»; `/categories` (`PUB-02`) стал явной точкой
  входа из шапки и подвала. Фильтр «30 дней» и `GET /api/new` — этап 4.5, в отчёте это помечено.
- **Информационные разделы — честные `SectionPage`, а не заглушки «в разработке».** Текст
  описывает то, что работает в коде, и отдельной сноской говорит, на каком этапе появится
  остальное (помощь — 12.2, правовые тексты — 12.3, жалобы — 10.1, трекинг — 6.5, новые
  бренды — 4.5); `/status` показывает реальное состояние обслуживания из статуса системы.
- **Поиск вынесен в `/search`, фильтры поиска не переносятся.** Старый `/catalog?q=…` ведёт на
  `/search?q=…`; фильтры цены и наличия в выдаче поиска — этап 5.1 (чипы и фасеты).
- **`ProductUnavailable` (`SYS-02`) не переводился на `SystemPage`.** У него свой макет с
  похожими, брендом и ссылкой на архив; остальные состояния (`SYS-01/03/06/07`, сбои страниц)
  используют `SystemPage` / `SystemErrorPage`.

## 4. Заглушки

- Новых заглушек нет. Информационные страницы sitemap — не заглушки-обманки: они открываются
  осмысленным текстом и честно указывают этап, где раздел наполняется (перечень разделов и
  этапов — в `sections.ts`, там же в сносках). Заглушки `ST-*` не затрагивались.

## 5. Проверки

- `npm run lint -w art-shop-backend` — зелёный; `npm run typecheck -w art-shop-backend` — зелёный
  (включая `prisma generate`); `npm run depcruise -w art-shop-backend` — 560 модулей, нарушений нет.
- `npm run test:unit -w art-shop-backend` — 92 файла / 902 теста зелёные.
- `npm run test:e2e -w art-shop-backend -- test/e2e/catalog-card-by-id.e2e-spec.ts` — 4 теста зелёные;
  `test/e2e/catalog.e2e-spec.ts` — 16 тестов; `test/e2e/product-archive.e2e-spec.ts` — 7 тестов.
- `npm run test:e2e -w art-shop-backend` — 53 файла / 362 теста зелёные (включая integration).
- `npm run web:check` — зелёный: eslint, tsc, vitest 91 файл / 411 тестов.

## 6. Ограничения и риски

- Серверного `301` для старых адресов нет (см. §3); если поисковики уже проиндексировали
  `/shops/…`, канонизация происходит только после выполнения JS. Для `/catalog?category=…`
  при желании можно добавить `301` на прокси — карта простая, но требует конфига стенда.
- `/new` показывает все товары по свежести: фильтр «за 30 дней» и `GET /api/new` — этап 4.5.
- `/new-brands`, `/help/*`, `/legal/*`, `/report*`, `/track` — информационные страницы до своих
  этапов; ссылки «пожаловаться», поиск по помощи и тексты документов появятся там же.
- `CookieConsent` пишет выбор в `localStorage`; аналитических скриптов и событий пока нет
  (этап 15.3, `ST-18`) — согласие хранится «на будущее» и проверяется тестом.
- Карточки `/b/{brand}/about` и `/b/{brand}/reviews` из sitemap не заводились: они относятся к
  Brand Space (этап 4.4) и `PUB-12` (P1); в списке маршрутов этапа 4.1 их не было.
- Ручной сценарий `DEMO.md` §8.17 автоматикой не заменяется — в браузере не прогонялся.
- `D-07` формально остаётся «не решено» у владельца продукта; реализован план этапа (новые
  адреса — основные, старые — алиасы).

## 7. Следующий шаг

Этап 4.2 плана — «Листинги: фильтры, сортировки, чипы, счётчик» (цикл 4 «Витрина и discovery»).
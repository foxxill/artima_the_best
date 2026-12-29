# Программа продуктовой карты · цикл 4 · этап 4.7: доступность, SEO и OG витрины

**Дата:** 2026-12-29.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.6.7.
**Статус:** закрыт — `sitemap.xml` и `robots.txt` собираются из БД и отдают только доступное
публике; canonical и `noindex` низкоценных фильтров работают на витрине; OG-превью есть у
карточки товара, бренда и подборки; `prefers-reduced-motion` отключает движение целиком;
аудит 6 ключевых экранов по WCAG 2.2 AA проведён, найденные отклонения исправлены, чек-лист —
`docs/DEMO.md` §8.22.

## 1. Что сделано

### 1.1 API

- **Домен** `editorial/domain/sitemap.ts`: правила адресов витрины (`sitemapProductPath`
  `/p/{slug}-{id}`, `sitemapBrandPath` `/b/{slug}`, `sitemapCollectionPath` `/selects/{slug}`,
  `sitemapCategoryPath` — два уровня `/c/{root}` и `/c/{root}/{sub}`, глубже адреса нет),
  `STATIC_SITEMAP_PATHS` (15 разделов), `ROBOTS_DISALLOW` (15 служебных префиксов),
  `escapeXml`, `absoluteUrl`, `sitemapDate`, `buildSitemapXml`, `buildRobotsTxt`,
  `SITEMAP_MAX_PRODUCTS = 5000`.
- **`SitemapService`** (`editorial/application/sitemap.service.ts`): `getSitemapXml()` собирает
  статику, видимые категории (`CatalogService.listVisibleCategories`), бренды витрины
  (`ShopsService.listPublicShops` + `isShopStorefrontVisible`), опубликованные подборки
  (`CollectionRepository.listPublished`) и опубликованные видимые товары видимых брендов
  (`CatalogService.listSitemapProducts`); `getRobotsTxt()` — `Allow: /`, `Disallow` служебных
  разделов и `Sitemap: {WEB_PUBLIC_URL}/sitemap.xml`.
- **Публичные маршруты** `GET /api/sitemap.xml` (`application/xml; charset=utf-8`) и
  `GET /api/robots.txt` (`text/plain; charset=utf-8`), `Cache-Control: public, max-age=900`
  (`SitemapController`); на стенде их проксирует reverse proxy по корневым адресам.
- **`catalog`**: `ProductRepository.listSitemapEntries(shopIds, limit)` — сырой SQL с теми же
  условиями видимости, что у `listPublished` (`PUBLISHED`, не скрыт, не снят модератором,
  `publishedAt IS NOT NULL`, видимая ветка категории, бренды из списка), `ORDER BY updatedAt DESC`;
  `CatalogService.listSitemapProducts` и `CatalogService.listVisibleCategories` (без побочного
  эффекта проекции поиска).

### 1.2 Web

- **`lib/seo.ts`**: `pageTitle` («{название} — ARTIMA»), `truncateDescription` (схлопывает
  пробелы, режет по границе слова до 160 символов), `absoluteUrl`, `buildSeoHead` — `title`,
  `description`, `canonical`, `robots` (`noindex, follow`), Open Graph (`og:title`,
  `og:description`, `og:image`, `og:type`, `og:url`, `og:site_name`) и Twitter Card
  (`summary_large_image` с картинкой).
- **`ui/Seo.tsx`**: применяет теги к `<head>` (обновляет существующие из `index.html`, не
  дублирует), при размонтировании возвращает прежние значения. Подключён на главной,
  листинге (`ListingPage`), карточке товара, бренде, подборке, поиске, `/selects`, `/brands`,
  `/new-brands`, `/categories`, «похожих», архиве, информационных разделах (`SectionPage`) и
  системных экранах (`SystemPage`).
- **Canonical и `noindex`**: у раздела — адрес без фильтров; любой фильтр, сортировка или метка
  (`activeFilterCount > 0 || chipTags.length > 0`) добавляет `noindex, follow`; `/brands` и
  `/selects` с фильтрами, `/search`, `/tag/{tag}`, `/p/{slug}-{id}/similar`, архив и системные
  экраны — `noindex`; SEO-поля категории (`seoTitle`, `seoDescription`, `heroText`) идут в
  `title` и `description` раздела.
- **`prefers-reduced-motion`**: глобальное правило в `styles.css` отключает анимации, переходы
  и плавную прокрутку (`animation-duration`/`transition-duration` → `0.01ms`, `scroll-behavior: auto`).
- **Контраст (WCAG 2.2 AA)**: добавлен токен `--color-signal-strong #c22a08` (5.1:1 на `paper`,
  5.8:1 с белым текстом); `text-signal` → `text-signal-strong` по всему web, `bg-signal` →
  `bg-signal-strong` у плашек с текстом (бейдж, счётчики шапки, системный баннер, офлайн-плашка);
  `signal` остался у декоративных заливок (точка логотипа, овал hero, полоса тоста). Подписи
  «без фото»/«лого» на `bg-card`/`bg-line/40` переведены на `text-ink/70`.
- **Доступность 6 ключевых экранов**: `aria-current="page"` у активного раздела в шапке и
  подкатегории в рейле; `aria-label` корзины озвучивает количество; `role="status"` у сообщения
  «Товар в корзине»; скрытый `h2` перед плитками листинга, поиска и подборки (плитки — `h3`);
  zoom галереи получил ловушку `Tab` и возврат фокуса на «Увеличить фото» по `Esc`/«Закрыть».

## 2. Файлы

Созданы:

- `apps/api/src/modules/editorial/domain/sitemap.ts` (+ `sitemap.spec.ts`);
- `apps/api/src/modules/editorial/application/sitemap.service.ts` (+ `sitemap.service.spec.ts`);
- `apps/api/src/modules/editorial/presentation/sitemap.controller.ts`;
- `apps/api/test/e2e/sitemap.e2e-spec.ts`;
- `apps/web/src/lib/seo.ts` (+ `seo.test.ts`), `apps/web/src/ui/Seo.tsx` (+ `Seo.test.tsx`);
- `apps/web/src/features/product/ProductGallery.test.tsx`,
  `apps/web/src/app/AppLayout.a11y.test.tsx`;
- `docs/history/dev_stages/product-map-stage4.7.md` (этот отчёт).

Изменены: `apps/api/src/modules/catalog/domain/product.repository.ts`,
`catalog/infrastructure/prisma-product.repository.ts`, `catalog/application/catalog.service.ts`,
`modules/editorial/editorial.module.ts`; `apps/web/src/styles.css`, `ui/{Badge,Button,PageState,
SystemBanner,OfflineNotice,SystemPage}.tsx`, `app/AppLayout.tsx`, `features/catalog/{ListingPage,
CategoryPage,TagPage,CategoriesIndexPage,CategoryRail,ProductTile,QuickAddButton}.tsx`,
`features/product/{ProductPage,SimilarPage,ProductGallery}.tsx`, `features/shop/{BrandSpacePage,
BrandsPage,NewBrandsPage,BrandBlocks}.tsx`, `features/selects/{CollectionPage,SelectsPage}.tsx`,
`features/search/SearchPage.tsx`, `features/archive/ArchivePage.tsx`,
`features/static/SectionPage.tsx`, `features/home/HomePage.tsx`, `features/reviews/ReviewsBlock.tsx`,
`features/community/FavoriteButton.tsx` и остальные файлы с `text-signal` (41 файл);
`features/catalog/CategoryPage.test.tsx`, `features/product/ProductPage.test.tsx`;
документация: `docs/API.md`, `docs/DEPLOYMENT.md`, `docs/DEMO.md`, `docs/TESTING.md`,
`docs/ARCHITECTURE.md`, `docs/STATUS.md`, `docs/decisions/0002-frontend-visual-system.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`,
`apps/web/README.md`, `.cline/skills/artima-development/references/artima-repo-facts.md`.

## 3. Решения

- **Sitemap и robots — в `editorial`.** Модуль уже собирает публичные агрегаты витрины
  (`GET /api/home`) и имеет доступ к `catalog` (товары, категории), `shops` (бренды) и своим
  подборкам — новых kernel-портов и модуля не понадобилось. `platform` остался для флагов,
  баннера и обслуживания.
- **Адреса sitemap строит API.** Правила совпадают с `apps/web/src/app/paths.ts` (`D-07`);
  категории — только двух уровней, потому что витрина знает `/c/{root}` и `/c/{root}/{sub}`,
  а более глубокие ветки адреса не имеют (их товары доступны по адресам категорий верхних
  уровней).
- **`robots.txt` не закрывает `/search` и фильтры.** Их запрет индексации — мета-тег `noindex`
  на странице: если закрыть адрес в `robots.txt`, робот не увидит `noindex`. В `robots.txt`
  только служебные и приватные разделы.
- **Canonical у листинга — адрес без query.** Дубли с фильтрами и сортировкой получают
  `noindex, follow` и canonical на чистый раздел; так низкоценные комбинации не попадают в
  индекс, а ссылочный вес идёт на раздел.
- **OG-теги формируются на клиенте.** SPA без SSR: `ui/Seo` ставит `og:*` и `twitter:*` в
  `<head>` после загрузки данных. Соцсети без JS увидят только `index.html` — серверный
  пререндер/мета-эндпоинт остаётся этапу 15.3 («SEO и аналитика с согласием»).
- **AA-вариант сигнального красного.** ADR-0002 фиксирует `signal #E8320C`; он даёт 3.8:1 на
  бумаге и 4.3:1 с белым текстом — ниже порога AA для обычного текста. Добавлен токен
  `--color-signal-strong #C22A08` (5.1:1 / 5.8:1), `signal` оставлен для декоративных заливок;
  ADR-0002 дополнен, палитра не менялась.
- **`WEB_PUBLIC_URL` — база абсолютных ссылок.** Уже есть в конфиге (ссылки fake-оплаты);
  sitemap и `Sitemap:` в `robots.txt` строятся от него, поэтому на стенде он должен совпадать
  с публичным адресом сайта.

## 4. Заглушки

- OG-превью для соцсетей без JS (Telegram/VK) не отдаются: нужен серверный пререндер или
  мета-эндпоинт — этап 15.3. Клиентские теги работают для поисковиков с JS и для превью в
  браузере.
- OG-превью статей Journal не реализовано: Journal — этап 11.1 (`JRN-03`), страниц ещё нет.
- `sitemap.xml` — один файл (до 5000 товаров); индекс sitemap-файлов понадобится при
  превышении лимита протокола (50 000 адресов) — вне программы.
- Автоматического аудита доступности (axe/Lighthouse в CI) нет: чек-лист `DEMO.md` §8.22
  проходится руками, браузерных e2e в проекте нет.

## 5. Проверки

- `npm run test:unit -w art-shop-backend -- src/modules/editorial` — 9 файлов / 83 теста
  зелёные (включая `sitemap.spec.ts` — 7, `sitemap.service.spec.ts` — 4).
- `npm run test:e2e -w art-shop-backend -- test/e2e/sitemap.e2e-spec.ts` — 3 теста зелёные
  (sitemap только опубликованного и доступного, приостановленный бренд выпадает, robots.txt).
- `npm run lint -w art-shop-backend`, `npm run depcruise -w art-shop-backend` (613 модулей,
  нарушений нет), `npm run typecheck -w art-shop-backend` — зелёные.
- `npm run web:check` — зелёный: eslint, tsc, vitest 106 файлов / 502 теста (включая
  `lib/seo.test.ts` — 7, `ui/Seo.test.tsx` — 4, `ProductGallery.test.tsx` — 5,
  `AppLayout.a11y.test.tsx` — 4, новые тесты canonical/`noindex` в `CategoryPage.test.tsx` и
  `ProductPage.test.tsx`).
- `npm run api:check` — зелёный: eslint, depcruise (613 модулей, нарушений нет), tsc (+ test
  tsconfig), unit 107 файлов / 1021 тест, e2e/integration 58 файлов / 397 тестов (включая
  `sitemap.e2e-spec.ts` — 3).

## 6. Ограничения и риски

- OG-теги клиентские (см. §4): для превью в мессенджерах нужен серверный рендер — этап 15.3.
- `sitemap.xml` и `robots.txt` на стенде требуют `location = /sitemap.xml` и
  `location = /robots.txt` в reverse proxy (`docs/DEPLOYMENT.md` §5): без них SPA отдаст
  `index.html`.
- Ручной чек-лист аудита `DEMO.md` §8.22 автоматикой не заменяется — в браузере не прогонялся;
  контраст посчитан по формулам WCAG, а не снят пипеткой с экрана.
- Замена `text-signal` → `text-signal-strong` прошла по всему web (41 файл), включая кабинеты
  и админку: визуально красный текст стал чуть темнее, поведение не менялось.

## 7. Следующий шаг

Цикл 5 «ARTIMA AI» — этап 5.1 «Гибридный поиск и чипы атрибутов» (цикл 4 «Витрина и discovery»
закрыт).

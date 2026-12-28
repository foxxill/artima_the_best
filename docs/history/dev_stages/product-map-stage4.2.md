# Программа продуктовой карты · цикл 4 · этап 4.2: Листинги — фильтры, сортировки, чипы, счётчик

**Дата:** 2026-12-28.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.6.2.
**Статус:** закрыт — `GET /api/listings` отдаёт выдачу, счётчик и фасеты одним запросом;
`ListingPage` синхронизирует фильтры и сортировки с адресом, показывает чипы, счётчик
«N товаров» и подсказки ослабления фильтров; мега-меню категорий строится из таксономии
и скрывает пустые подкатегории.

## 1. Что сделано

### 1.1 API

- `GET /api/listings` (`CatalogController.listings`, `CatalogService.listListings`) — листинг
  витрины (`CAT-01…CAT-06`): `category`, `sub`, `tags`, `attr[<код>]`, `brand`, `city`,
  `availability`, `maxLeadDays`, `minPriceMinor`, `maxPriceMinor`, `inStock`, `sort`, `cursor`,
  `limit`. Ответ `{ items, nextCursor, total, facets }`.
- Сортировки `CAT-04`: `recommended` (по умолчанию: `salesCount DESC, publishedAt DESC, id DESC`),
  `new`, `price_asc`, `price_desc`, `fast_shipping` (`COALESCE(leadTimeDays, productionDaysMax, 0)`
  по возрастанию, затем свежесть). Курсор `v3` для составных ключей (`v3|sort|key|publishedAt|id`),
  `v2` и legacy `publishedAt|id` понимаются как раньше; курсор чужой сортировки и мусор —
  `422 INVALID_CURSOR`.
- Фильтры: `brand` — через `shops.getShopBySlug` (`404 SHOP_NOT_FOUND`/`410 SHOP_SUSPENDED`),
  `city` — через `shops.listPublicShops` без учёта регистра (несовпадение с `brand` — пустая
  выдача), `availability` — режимы наличия (OR), `maxLeadDays` — срок отправки не больше N,
  `sub` уточняет `category` (чужая ветка — `404 CATEGORY_NOT_FOUND`).
- Фасеты (`ListingFacets`): категории, бренды (имя и город — из `shops`), города, режимы
  наличия, корзины срока (`≤1/3/7/14/30` и `>30`), опции характеристик (активные фильтруемые
  определения, опции со счётчиком > 0). Каждый фасет считается без собственного фильтра
  (бренд и город — без `brand`/`city`, наличие — без `availability`, срок — без `maxLeadDays`,
  характеристики — без `attr[...]`), поэтому витрина показывает соседние варианты выбора.
- `total` — число товаров под всеми фильтрами (счётчик «N товаров»).
- Репозиторий: общий набор условий `listingWhere(query, options)` для выдачи, счётчика и
  фасетов; `countPublished`, `facetPublished`, `facetBrands`; `ListingRow` получил `salesCount`
  и `leadDays` для курсоров. Миграций нет: схема не менялась.

### 1.2 Web

- `ListingPage` (`features/catalog/ListingPage.tsx`) — единый листинг для `/c/…`, `/tag/…`,
  `/new`: фильтры и сортировка читаются из query и пишутся в него (`CAT-01`), запрос —
  `GET /api/listings`; `CatalogPage` оставлен тонкой обёрткой для существующих маршрутов.
- `ListingFilters` — панель фильтров на нативных полях формы (цена, наличие, срок отправки,
  бренд, город, характеристики) со счётчиками из фасетов; `aria-label` у формы и полей,
  клавиатура и скринридеры работают без дополнительной логики.
- Чипы активных фильтров (`Выбрано`) с удалением по одному, «Сбросить» очищает фильтры,
  но не раздел и не метку; счётчик «N товаров» (`aria-live="polite"`, русское склонение).
- Сортировки `Рекомендуем`/`Свежее`/`Сначала дешевле`/`Сначала дороже`/`Быстрая отправка`;
  для «Рекомендуем» — раскрывающееся пояснение «Как формируется» со ссылкой на `/how-we-curate`.
- Пустое состояние (`CAT-06`): при нуле результатов — кнопки «Убрать «…»» по каждому активному
  фильтру и ссылка «спросите ARTIMA AI».
- Подгрузка следующих страниц курсором не меняет адрес; позиция прокрутки запоминается в
  `sessionStorage` по адресу с фильтрами и восстанавливается при возврате (`CAT-01`).
- `MegaMenu` (`NAV-01`) в шапке вместо ссылки «Каталог»: дерево из `GET /api/categories`,
  пустые подкатегории скрываются по счётчикам `GET /api/listings` (`facets.categories`),
  `aria-expanded`/`aria-controls`, закрытие по Escape, клику вне панели и переходу по ссылке,
  фокус возвращается на кнопку.
- `CategoryPage` передаёт в листинг корень и подкатегорию (`category`, `sub`); `FilterBar`
  удалён — его заменила панель `ListingFilters`.

## 2. Файлы

Созданы:

- `apps/api/src/modules/catalog/domain/listing-facets.ts` (+ `listing-facets.spec.ts`);
- `apps/api/src/modules/catalog/application/dto/listings.query.ts`;
- `apps/api/test/e2e/listings.e2e-spec.ts`;
- `apps/web/src/features/catalog/ListingPage.tsx`, `ListingFilters.tsx`, `MegaMenu.tsx`
  (+ `MegaMenu.test.tsx`), `listing-filters.ts` (+ `listing-filters.test.ts`);
- `docs/history/dev_stages/product-map-stage4.2.md` (этот отчёт).

Изменены: `apps/api/src/modules/catalog/domain/listing-cursor.ts` (+ `.spec.ts`),
`domain/product.entity.ts`, `domain/product.repository.ts`,
`infrastructure/prisma-product.repository.ts`, `application/catalog.service.ts` (+ `.spec.ts`),
`application/dto/list-products.query.ts` (экспорт `tagsParam`), `presentation/catalog.controller.ts`,
`catalog/index.ts`; `apps/web/src/api/types.ts`, `api/catalog.ts` (+ `catalog.test.ts`),
`features/catalog/queries.ts`, `CatalogPage.tsx` (+ `.test.tsx`), `CategoryPage.tsx`
(+ `.test.tsx`), `app/AppLayout.tsx`; удалён `features/catalog/FilterBar.tsx`;
документация: `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/DEMO.md`, `docs/STATUS.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`,
`apps/web/README.md`.

## 3. Решения

- **Фасеты считает `catalog`, а не `search`.** План относит фасеты к данным/проекциям `search`,
  но `search.ProductSearchDoc` не содержит характеристик, режима наличия, срока и города, а
  добавление полей потребовало бы миграции, бэкфилла и чтения листинга из read-model (товары
  без документа выпадали бы из выдачи). Листинг и фасеты считаются одним набором условий
  `listingWhere` по таблицам `catalog`; имена брендов и города добавляются через публичный API
  `shops`. Проекция `search` остаётся для текстового и векторного поиска (этап 5.1).
- **«Рекомендуем» — объяснимая сортировка без fair exposure.** `salesCount DESC, publishedAt DESC,
  id DESC`: сначала товары с продажами, затем свежие публикации; метки редакции и оплата на
  позицию не влияют. Квоты показа новых брендов и ограничение «не более 2 товаров бренда подряд»
  (`CAT-07`) — этап 5.3; в UI есть ссылка «Как формируется».
- **Срок отправки — `COALESCE(leadTimeDays, productionDaysMax, 0)`.** Одно выражение для
  фильтра `maxLeadDays`, сортировки `fast_shipping`, курсора и фасета; дата предзаказа не
  участвует, чтобы ключ курсора не зависел от текущего времени.
- **Курсор `v3` для составных ключей.** `v2` (`new`, цена) и legacy `publishedAt|id` не
  меняются — старые ссылки работают. Для `fast_shipping` (срок ASC, свежесть DESC) условие
  курсора расписано по частям: составное сравнение строк не подходит при разном направлении.
- **Фасет без собственного фильтра.** Бренд и город считаются по всем витринным мастерским
  (`facetBrands` с полным списком `shopIds`), наличие/срок/характеристики — с пропуском своего
  условия; так панель показывает соседние варианты выбора, а не только выбранный.
- **`GET /api/products` не менялся.** Витрина бренда, блоки главной и подборки продолжают
  работать на нём; листинг разделов перешёл на `GET /api/listings`.
- **Мега-меню скрывает пустые подкатегории по счётчикам листинга.** Отдельного эндпоинта
  счётчиков нет: `useCategoryCounts` берёт `facets.categories` из `GET /api/listings?limit=1`;
  пока счётчиков нет (загрузка или ошибка), дерево показывается целиком.

## 4. Заглушки

- Новых заглушек нет. `noindex` для низкоценных комбинаций фильтров и SEO-разметка листинга —
  этап 4.7; квоты fair exposure (`CAT-07`) — этап 5.3; фасеты поиска — этап 5.1.

## 5. Проверки

- `npm run api:check` — зелёный (код 0): eslint, depcruise (563 модуля, нарушений нет),
  tsc (+ test tsconfig), unit 93 файла / 914 тестов, e2e/integration 54 файла / 369 тестов
  (включая `listings.e2e-spec.ts` — 7 тестов, `catalog.e2e-spec.ts` и
  `listing-attributes.e2e-spec.ts` — 23 теста).
- `npm run web:check` — зелёный: eslint, tsc, vitest 93 файла / 424 теста (включая
  `CatalogPage.test.tsx` — синхронизация URL и фильтров, `MegaMenu.test.tsx`,
  `listing-filters.test.ts`, `api/catalog.test.ts`).
- Миграций нет: `prisma:validate` и `prisma:generate` не требовались (схема не менялась).

## 6. Ограничения и риски

- Фасеты считаются отдельными SQL-запросами (категории, наличие, срок, характеристики, бренды)
  по одному набору условий: на демо-объёме это дёшево, при росте каталога понадобится
  материализация или кэш (этап 15.2 «Производительность»).
- `city` сравнивается по точному названию без учёта регистра: «Пермь» и «Пермский край» —
  разные города; справочника городов пока нет.
- `fast_shipping` и `maxLeadDays` используют `leadTimeDays`/`productionDaysMax`; дата
  предзаказа (`PREORDER`) в срок не входит — для предзаказов срок задаётся `leadTimeDays`.
- Мега-меню работает на десктопе (`lg`); на мобиле разделы по-прежнему в горизонтальной
  полосе категорий под шапкой.
- Ручной сценарий `DEMO.md` §8.18 автоматикой не заменяется — в браузере не прогонялся.

## 7. Следующий шаг

Этап 4.3 плана — «Карточка товара (PDP)» (цикл 4 «Витрина и discovery»).


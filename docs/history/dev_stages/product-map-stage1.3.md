# Программа продуктовой карты · цикл 1 · этап 1.3: фильтры из атрибутов и скрытые категории

**Дата:** 2026-12-27.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.3.3.
**ADR:** [`docs/decisions/0006-taxonomy-and-attributes.md`](../../decisions/0006-taxonomy-and-attributes.md)
(уточнения 1.3).
**Статус:** закрыт — фильтры работают по живому словарю, скрытые ветки убраны из витрины.

## 1. Что сделано

- **Фильтры листинга** (`GET /api/products?attr[<код>]=…`): домен `attribute-filter.ts`
  (`buildAttributeFilters`, `splitValues`) проверяет значения по живому словарю
  (`TaxonomyRepository.listDefinitions`, только активные определения с `isFilterable`);
  `ProductListQuery.attributes` → `EXISTS` по `ProductAttribute` в том же SQL, что и листинг
  (`AND` между кодами, `OR` внутри кода), keyset-курсор и сортировки не менялись.
  Поддержаны `SELECT`/`MULTISELECT` (slug'и), `NUMBER` (точное значение, `min..max`, открытые
  `..max`/`min..`), `BOOL`; `TEXT`/`DIMENSIONS` — `422 VALIDATION_ERROR` (до фасетов/UI 4.1).
- **Разбор query**: Express 5 использует `query parser: simple`, поэтому `?attr[material]=…`
  приходит литеральным ключом; `z.preprocess` в `list-products.query.ts` собирает и литеральные
  ключи, и вложенный `attr`, объединяет повторяющиеся параметры, оставляет остальные поля схеме.
- **Скрытые категории** (закрытие вопроса 1.2): миграция `SearchCategory.isActive/position`;
  `catalog` передаёт их снимком (`listCategories`, `syncCategories`), `search:rebuild` обновляет.
  Листинг, фиды (`listPublishedByIds`, `listNewestPublishedByShopIds`) и карточка товара
  учитывают активность **всей ветки** (по `Category.path`); поиск/«похожие»/популярное и фильтр
  категорий исключают документы под скрытым путём, скрытая категория в поиске — `404`.
- **Тесты**: unit `attribute-filter.spec.ts` (13), `list-products.query.spec.ts` (+4);
  e2e `listing-attributes.e2e-spec.ts` (6); интеграционный `search.integration-spec.ts` (+1).

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261227190000_search_category_visibility/migration.sql`;
- `apps/api/src/modules/catalog/domain/attribute-filter.ts` (+ spec);
- `apps/api/test/e2e/listing-attributes.e2e-spec.ts`.

Изменены: `search.prisma` (`SearchCategory.isActive/position`), `product-search-snapshot.ts`,
`prisma-search.repository.ts` (снимок категорий, скрытый фильтр в четырёх запросах,
`findCategoryPath`), `prisma-product.repository.ts` (`VISIBLE_CATEGORY_FILTER`,
`attributeFilterCondition`), `product.entity.ts` (`ProductListQuery.attributes`),
`list-products.query.ts` (+ spec), `catalog.service.ts` (+ spec: `TaxonomyRepository`,
`visibleCategories` для карточки), `admin-category.service.ts` (+ spec), `scripts/search-rebuild.mjs`,
`search.integration-spec.ts`; документация — `docs/API.md`, `docs/DATA-MODEL.md`,
`docs/ARCHITECTURE.md`, `docs/TESTING.md`, `docs/ROADMAP.md`,
`docs/decisions/0006-taxonomy-and-attributes.md`, `docs/product/product-map-plan-v1.md`,
`docs/product/catalog-taxonomy.md`.

## 3. Решения

- **Источник фильтра — `catalog`, а не проекция поиска.** `GET /api/products` и так читает
  `catalog`; `EXISTS` по `ProductAttribute` даёт живые значения без лага `search`, без миграции
  `ProductSearchDoc` и без `search:rebuild`. `ProductSearchDoc.attributes`/`attributeFacets`
  вернутся на этапах 2.13/4.1 вместе с фасетными счётчиками и UI (ADR-0006).
- **Семантика фасетов:** `OR` внутри кода (повторные параметры и запятые), `AND` между кодами.
  `isFilterable` — единственный переключатель: новое определение из админки появляется на витрине
  без деплоя.
- **Диапазоны чисел:** `1..3`, `..3`, `1..` и точные `1,2.5`; перевёрнутый/пустой диапазон и
  значения сверх `1e9` — `422`. `TEXT`/`DIMENSIONS` фильтровать пока нечем (нужны UI и фасеты).
- **Скрытый предок скрывает поддерево везде:** `NOT EXISTS` по `Category.path` в SQL листинга и
  `visibleCategories` для карточки; `search` использует `SearchCategory.isActive` и
  `categoryPath LIKE path || '%'`, не читая `catalog`.
- **Keyset-курсор не меняется:** фильтры только сужают множество, курсор по-прежнему
  `(sort-key, id)`. Регресс проверен e2e (страница 1 → `nextCursor` → страница 2).
- **Разбор query на уровне схемы:** `z.preprocess` нормализует `attr[...]` до валидации полей;
  Zod отвечает за форму (код ≤60, значение ≤200), домен — за смысл (тип/справочник/причины).

## 4. Открытые вопросы и ограничения

- `D-06` и `D-04` без изменений; `D-06` на код по-прежнему не влияет.
- Фасетные счётчики **с учётом выбранных фильтров** не делались: `GET /api/taxonomy` отдаёт
  только глобальные `productCount`. Это этап 2.13 (discovery) и 4.1 (UI).
- Фильтры `TEXT`/`DIMENSIONS` (в том числе диапазон по одной оси габаритов) — после появления UI.
- `ProductSearchDoc.attributes`/`attributeFacets` не заполняются (осознанно, см. решения).
- Web-фильтры не добавлены: этап 1.4 (админка таксономии, редактор, PDP) и 2.13 (листинг UI).
- Активность бренда в фильтрах листинга уже учитывается через `listActiveShopIds`, но в
  `productCount` таксономии — нет (до фасетов).

## 5. Проверки

- `npm run migrate:deploy` — миграция `search_category_visibility` применена (34-я).
- API unit: 571 тест (было 554) — `attribute-filter` (13), схема листинга (+4);
  e2e: 275 сценариев (было 268) — `listing-attributes` (6), скрытая категория в поиске (+1).
- `npm run check -w art-shop-backend` — зелёный (eslint, depcruise, tsc, unit, e2e);
  `npm run web:check` — 217 тестов (web не менялся).
- `npm run search:rebuild` — 42 категории с `isActive/position`, 58 товаров.

## 6. Следующий шаг

Этап 1.4 — web: `WEB/features/admin/TaxonomyPage.tsx` (дерево, определения, словари, порядок),
шаг «категория → обязательные атрибуты» в `ProductEditor`, блок `PDP-09` на карточке товара
(габариты, вес, размерная сетка по наличию определения), блокировка публикации с подсказкой
`missing` из `422 ATTRIBUTE_REQUIRED`.


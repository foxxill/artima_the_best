# Программа продуктовой карты · цикл 1 · этап 1.4: web — админка словаря, характеристики в редакторе и на PDP

**Дата:** 2026-12-27.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.3.4.
**ADR:** [`docs/decisions/0006-taxonomy-and-attributes.md`](../../decisions/0006-taxonomy-and-attributes.md).
**Статус:** закрыт — админ меняет словарь без деплоя, бренд видит нехватку до публикации,
покупатель видит структурированные характеристики.

## 1. Что сделано

### 1.1 API карточки: характеристики разрешает сервер

- `catalog/domain/product-attributes.ts`: `AttributeDefinitionForPresentation`, `DescribedAttribute`
  и `describeProductAttributes(definitions, rows)` — человекочитаемые значения (`SELECT` — название
  опции, `MULTISELECT` — массив, `NUMBER`/`TEXT`/`BOOL` — как есть, `DIMENSIONS` —
  `{ length, width, height }`). Вход описан структурно, чтобы домен не зависел от
  `TaxonomyRepository` (нет цикла `product-attributes ↔ taxonomy.repository`).
- `CatalogService.getProduct`: после проверок видимости параллельно читает
  `TaxonomyRepository.listDefinitions()` и `findJoinedRows([productId])` и отдаёт
  `ProductCard.attributes`; `ProductCardResponse.attributes` — в `catalog.controller.ts`.
  Порядок берётся из репозитория (`position`, `code`), неактивное определение в карточку не
  попадает, значение опции, убранной из словаря, отдаётся сохранённым `slug`.
- Правило наследования на витрине не дублируется: PDP получает готовые подписи и единицы,
  а редактор бренда работает с живым словарём (`GET /api/taxonomy`) и сырыми значениями seller-API.

### 1.2 Web: типы и API-клиент

- `api/types.ts`: `Category`/`AdminCategory` получили `isActive`, `seoTitle`, `seoDescription`,
  `heroText`; `ProductCard.attributes`, `SellerProduct.attributes`, `attributes?` в
  `Create/UpdateProductInput`; типы словаря `PublicTaxonomy*`, `AdminAttribute*`, `AttributeValue`
  и входы создания/правки определения и опции.
- `api/taxonomy.ts` (новый): `getTaxonomy`, `listAdminAttributes(categoryId?)`, CRUD определений и
  опций (`ADMIN`); `api/catalog.ts` умеет отправлять `attr[<код>]` повторяющимися параметрами
  (пригодится в 2.13, тест на URL уже есть).
- `features/taxonomy/`: `applicable.ts` (зеркало серверного правила: свои + `includeDescendants`,
  ближайшее перекрывает, порядок `position → code`), `draft.ts` (значения API ↔ черновики формы,
  пустые не отправляются, `false` у `BOOL` — значение, неполные габариты отбрасываются,
  `missingAttributeCodes` для `details.missing`), `queries.ts` (`useTaxonomy`, `['taxonomy']`).

### 1.3 Админка словаря (`ADM-29`)

- `features/admin/TaxonomyPage.tsx` + вкладка «Характеристики» (`ADMIN`) и маршрут
  `/admin/taxonomy`: слева дерево категорий (скрытые — с бейджем), справа определения выбранной
  категории (`type`, `unit`, `isRequired`, `isFilterable`, `includeDescendants`, `position`,
  `isActive`, `usageCount`) и значения справочника с `usageCount`.
- Создание определения с опциями строками `значение | slug | синонимы`; правка без `code`/`type`;
  удаление определения и значения через `ConfirmDialog` (`409 ATTRIBUTE_IN_USE`);
  `ATTRIBUTE_CODE_TAKEN`, `SLUG_TAKEN`, `ATTRIBUTE_DEFINITION_INVALID` объясняются человекочитаемо;
  после мутаций инвалидируются `['admin-attributes']`, `taxonomy`, `product`.

### 1.4 Витринные поля категорий

- `features/admin/CategoriesPage.tsx`: флажок «Показывать на витрине» (`isActive`) и поля
  `seoTitle`/`seoDescription`/`heroText` в создании и правке, бейдж «скрыта» в дереве; правка шлёт
  только тронутые поля, пустой текст очищает значение (`null`); инвалидация `['taxonomy']` тоже,
  потому что скрытие ветки меняет живой словарь.

### 1.5 Редактор товара (`STU-08`)

- `features/seller/ProductAttributesFields.tsx`: контрол по типу (справочник, мультиселект,
  число с единицей, текст, флажок, три поля габаритов), звёздочка у обязательных, кнопка
  «Очистить», подсказка `help`.
- `ProductForm`/`ProductEditForm`: применимые определения считаются по выбранной категории;
  значения хранятся по категориям (`attributeEdits[categoryId]`), поэтому смена категории не
  тащит чужие коды, а возврат сохраняет набранное; создание отправляет только заполненные коды,
  правка — полную замену (`{}` очищает); подсказка «Для публикации заполните: …» строится из
  `isRequired` и текущих значений, черновик сохраняется свободно.
- `SellerProducts`: `422 ATTRIBUTE_REQUIRED` показывает названия из `details.missing`
  (`getTaxonomy` → `name`), а не коды.

### 1.6 Карточка товара (`PDP-09`)

- `features/product/ProductPage.tsx`: секция «Характеристики» после описания — «название —
  значение», `NUMBER` с единицей, габариты `Д × Ш × В`, флаги «Да/Нет»; пустой `attributes`
  скрывает секцию целиком.

## 2. Файлы

Созданы:

- `apps/web/src/api/taxonomy.ts` (+ `taxonomy.test.ts`);
- `apps/web/src/features/taxonomy/{applicable.ts,applicable.test.ts,draft.ts,draft.test.ts,queries.ts}`;
- `apps/web/src/features/admin/TaxonomyPage.tsx` (+ test);
- `apps/web/src/features/seller/ProductAttributesFields.tsx` (+ test);
- `docs/history/dev_stages/product-map-stage1.4.md` (этот отчёт).

Изменены: `apps/api/src/modules/catalog/domain/product-attributes.ts` (+ spec),
`catalog.service.ts` (+ spec), `presentation/catalog.controller.ts`,
`apps/api/test/e2e/listing-attributes.e2e-spec.ts`; web — `api/types.ts`, `api/catalog.ts`
(+ test), `app/App.tsx`, `features/admin/AdminLayout.tsx`, `features/admin/CategoriesPage.tsx`
(+ test), `features/seller/{ProductForm,ProductEditForm}.tsx` (+ tests),
`features/seller/SellerProducts.tsx` (+ test), `features/product/ProductPage.tsx` (+ test),
фикстуры `AdminProductsPage.test.tsx`, `CatalogPage.test.tsx`, `HomePage.test.tsx`,
`QuickAddButton.test.tsx`; документация — `docs/API.md`, `docs/TESTING.md`, `docs/ROADMAP.md`,
`docs/product/product-map-plan-v1.md`, `apps/web/README.md`, `docs/history/dev_stages/README.md`.

## 3. Тесты и проверки

- `npm run api:check` — зелёный: eslint, depcruise (441 модуль, нарушений нет), `tsc` (оба
  конфига), unit 71 файл / 577 тестов, e2e+integration 40 файлов / 276 тестов. В e2e
  `listing-attributes.e2e-spec.ts` добавлена проверка карточки: `material` → «Хлопок»,
  `razmer` → `M`, `god` → `2021` (`unit: "год"`), `ruchnaya` → `true`, товар без значений → `[]`.
- `npm run web:check` — зелёный: eslint (без предупреждений), `tsc` (оба конфига), vitest
  59 файлов / 257 тестов.
- `npm run web:build` — код 0 (только штатное предупреждение о размере чанка).

## 4. Решения и границы

- Словарь в редакторе и на PDP читается из двух источников намеренно: карточке нужны готовые
  подписи (`attributes[]` с сервера), редактору — живой словарь с `isRequired` и справочником,
  поэтому web-зеркало наследования покрыто unit-тестами и сверяется с серверным поведением.
- `code`, `type` и `categoryId` определения неизменяемы — на них ссылаются значения и фильтры;
  используемые определения/значения не удаляются, их выключают (`isActive`).
- UI-фильтры листинга и фасеты остаются на 2.13/4.1 (`ProductSearchDoc.attributes` не менялся);
  `D-04` (пустой словарь) и `D-06` (перенос дерева) не трогались; миграций нет.

## 5. Что дальше

Этап 2.1 плана — режимы наличия и сроки (`IN_STOCK`, `MADE_TO_ORDER`, `PREORDER`,
`ONE_OF_A_KIND`, `LIMITED_EDITION`) с CHECK-инвариантами и полями в карточке.


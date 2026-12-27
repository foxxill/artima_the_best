# Программа продуктовой карты · цикл 1 · этап 1.1: словарь характеристик

**Дата:** 2026-12-27.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.3.1.
**ADR:** [`docs/decisions/0006-taxonomy-and-attributes.md`](../../decisions/0006-taxonomy-and-attributes.md).
**Статус:** закрыт — миграция применена, словарь и бэкфилл работают, api unit + e2e зелёные.

## 1. Что сделано

- **Данные** (`catalog.prisma`, миграция `20261227170000_taxonomy_attributes`): enum
  `AttributeType` (`SELECT|MULTISELECT|NUMBER|TEXT|BOOL|DIMENSIONS`); `AttributeDefinition`
  (`categoryId`, `includeDescendants`, `code`, `name`, `help`, `type`, `unit`, `isRequired`,
  `isFilterable`, `position`, `isActive`, `@@unique([categoryId, code])`); `AttributeOption`
  (`value`, `slug`, `synonyms[]`, `position`, `@@unique([definitionId, slug])`);
  `ProductAttribute` (`optionId`/`valueText`/`valueNumber`/`valueBool`/`valueLength/Width/Height`,
  `@@unique([productId, definitionId, optionId])`). `Category` получила `isActive`, `seoTitle`,
  `seoDescription`, `heroText`.
- **Инварианты в БД** (вручную в миграции, Prisma их не выражает): CHECK формы значения
  (`ProductAttribute_value_shape_chk`), трёх осей (`_dimensions_chk`), формата `code`
  (`^[a-z][a-z0-9_-]{1,40}$`), `unit` ровно для `NUMBER`/`DIMENSIONS`, непустых значений опций;
  частичный уникальный индекс скалярного значения
  (`ProductAttribute_product_definition_scalar_uq ... WHERE "optionId" IS NULL`); FK
  `definitionId`/`optionId` — `RESTRICT`, `productId` — `CASCADE`.
- **Дерево категорий**: миграции 5→6 не потребовалось — `seed:categories` с этапа «Демо v2»
  создаёт шесть корней, совпадающих с картой (`odezhda`, `aksessuary`, `dom`, `art-print`,
  `kollektsionnoe`, `personalizaciya`). `D-06` остаётся открытым: механизм и словарь от выбора
  не зависят.
- **Сид** `apps/api/scripts/seed-taxonomy.mjs` (`npm run seed:taxonomy`): 24 определения и
  89 опций по шести корням, идемпотентный upsert по `slug` категории; бэкфилл существующих
  товаров — обязательные значения по `defaults`, `material` по совпадению `Product.materials`
  с опциями/синонимами (иначе «Другое»), заполненное не перезаписывается. На демо-данных:
  58 товаров, 105 значений, ни одного товара без обязательных характеристик.
- **Админка**: `AdminCategoryService.delete` проверяет `countAttributeDefinitions` и отдаёт
  `409 CATEGORY_NOT_EMPTY` до FK-ошибки; `CategoryRepository` получил метод и Prisma-реализацию.
- **Тесты**: e2e `taxonomy-attributes.e2e-spec.ts` (11 сценариев на реальной БД) — уникальность
  скаляра, несколько строк `MULTISELECT`, `SELECT`, запрет смешения форм, неполные габариты,
  сохранение трёх осей, формат `code`, обязательный `unit`, одинаковый `code` в разных
  категориях, `RESTRICT` на определении и категории; unit — новый кейс guard удаления.

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261227170000_taxonomy_attributes/migration.sql`;
- `apps/api/scripts/seed-taxonomy.mjs`;
- `apps/api/test/e2e/taxonomy-attributes.e2e-spec.ts`.

Изменены: `apps/api/prisma/schema/catalog.prisma`, `apps/api/package.json`,
`package.json` (скрипт `seed:taxonomy`),
`apps/api/src/modules/catalog/domain/category.repository.ts`,
`apps/api/src/modules/catalog/infrastructure/prisma-category.repository.ts`,
`apps/api/src/modules/catalog/application/admin-category.service.ts` (+ spec); документация —
`docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `docs/DEPLOYMENT.md`, `docs/TESTING.md`,
`docs/ROADMAP.md`, `docs/decisions/0006-taxonomy-and-attributes.md`,
`docs/decisions/0009-marketplace-legal-and-money-model.md` (строка `D-06`),
`docs/product/product-map-plan-v1.md`, `docs/product/catalog-taxonomy.md` (переписан).


## 3. Решения

- **`code` уникален в пределах категории, не глобально.** Одинаковый `material` у разных корней —
  норма; фильтр `attr[<код>]` разрешается в контексте поддерева листинга (этап 1.3), а глобальный
  поиск передаёт категорию вместе с фильтром. Иначе коды пришлось бы неймспейсить.
- **Сид — скрипт, а не миграция.** `Category.id` генерирует `seed:categories` случайно; миграция
  на чистой БД выполнилась бы раньше сида и не нашла категорий. Сид делает upsert по
  `(categoryId, code)` и `(definitionId, slug)`.
- **CHECK вместо триггеров.** БД гарантирует форму значения, формат кода, уникальность и `unit`;
  соответствие типа определения заполненному полю и обязательность проверяет домен/API в 1.2.
- **`DIMENSIONS` — три числовых столбца**, а не JSON: фильтры по осям и CHECK проще, вес —
  отдельное `NUMBER` (например, `кг`), чтобы не смешивать шкалы. `Float` допустим только для
  измерений; деньги остаются `Int` в копейках.
- **Наследование: предок → поддерево, ближе к товару — приоритет.** Бэкфилл и будущая валидация
  собирают применимые определения по `path`; конфликт кодов в ветке запретит CRUD в 1.2.
- **Категория со словарём не удаляется.** FK `RESTRICT` дал бы 500; сервис проверяет заранее и
  отдаёт `409 CATEGORY_NOT_EMPTY` с понятным сообщением.

## 4. Открытые решения и ограничения

- **`D-06`** — шесть корней уже в данных, но решение владельца не принято; перенос — отдельный
  обратимый шаг, черновик правил — [`catalog-taxonomy.md`](../../product/catalog-taxonomy.md).
- `D-04` — ограничения категорий не реализованы: словарь пуст, флаг и проверки появятся в 10.1.
- Обязательность атрибутов и типы значений пока не блокируют публикацию: валидация — этап 1.2
  (`ATTRIBUTE_REQUIRED`, `ATTRIBUTE_VALUE_INVALID`), админ-CRUD словаря — тоже 1.2 (`ADM-29`).
- `seed:taxonomy` перезаписывает метаданные определений/опций из кода: это dev/demo-сид; правки
  из админки на проде сидом не запускаются.
- Проекция поиска атрибуты не получает (`search.ProductSearchDoc`), фильтры `attr[...]` — этап 1.3.
- `ProductVariant.attributes` (JSON) остаётся уровнем варианта; продуктовый словарь — отдельный слой.

## 5. Проверки

- `prisma validate`, `prisma generate`, `migrate deploy` (dev и `art_shop_test`, 33 миграции) —
  успешно; `prisma migrate status` — «Database schema is up to date».
- `seed:taxonomy` дважды: второй прогон — «товаров 0, значений 0», счётчики 24/89 стабильны;
  SQL-проверка «товаров без обязательных характеристик» — 0.
- `search:rebuild` — зелёный (проекция не зависит от словаря до 1.3).
- API unit: 506 тестов (было 505) — новый кейс guard удаления категории.
- e2e: 252 сценария (было 241) — новые 11 в `taxonomy-attributes.e2e-spec.ts`.
- `npm run check -w art-shop-backend` — зелёный (eslint, depcruise, tsc, unit, e2e);
  `npm run web:check` — 217 тестов зелёные (web не менялся).

## 6. Следующий шаг

Этап 1.2 — API таксономии и валидация атрибутов: `GET /api/taxonomy`, админ-CRUD определений и
опций, ошибки `ATTRIBUTE_REQUIRED`/`ATTRIBUTE_VALUE_INVALID`/`ATTRIBUTE_IN_USE`, value object
`ProductAttributes` в домене и сохранение значений в seller `POST/PATCH /api/seller/products`.

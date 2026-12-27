# Программа продуктовой карты · цикл 1 · этап 1.2: API таксономии и валидация атрибутов

**Дата:** 2026-12-27.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.3.2.
**ADR:** [`docs/decisions/0006-taxonomy-and-attributes.md`](../../decisions/0006-taxonomy-and-attributes.md).
**Статус:** закрыт — API и валидация работают, миграций нет, api unit + e2e зелёные.

## 1. Что сделано

- **Домен** (`catalog/domain/product-attributes.ts`): value object `ProductAttributes` —
  `selectApplicableDefinitions` (свои + унаследованные по `includeDescendants`, ближе к товару
  перекрывает предка), `normalizeProductAttributes` (все 6 типов → строки `ProductAttribute`),
  `findMissingRequiredAttributes`, `assertAttributeDefinitionShape`, `presentAttributes`
  (строки → форма API). Порт `taxonomy.repository.ts`; `visibleCategories` в `category.entity.ts`
  (скрытая ветка не «всплывает» в корень).
- **Инфраструктура**: `prisma-taxonomy.repository.ts` — CRUD определений/опций, счётчики
  использования (определения, опции, опубликованные товары по опциям), joined-строки значений;
  unique/FK нарушения переводятся в `ATTRIBUTE_CODE_TAKEN`, `SLUG_TAKEN`, `CATEGORY_NOT_FOUND`,
  `ATTRIBUTE_IN_USE`. `PrismaProductRepository` пишет значения вложенной записью в транзакции
  товара (`create` — `attributes.create`, `update` — `deleteMany` + `createMany`).
  `PrismaCategoryRepository` — витринные поля `isActive`, `seoTitle`, `seoDescription`, `heroText`.
- **API**:
  - `GET /api/taxonomy` — дерево активных категорий, активные определения и опции,
    `productCount` опции (опубликованные, не скрытые и не снятые модератором товары);
  - `GET/POST/PATCH/DELETE /api/admin/attributes` и `POST/PATCH/DELETE /api/admin/attributes/:id/options`
    (`ADMIN`): `code`/`type`/`categoryId`/slug опции неизменяемы, slug опции строится транслитом
    из значения, синонимы — в нижний регистр, удаление используемых — `409 ATTRIBUTE_IN_USE`;
  - seller `POST/PATCH /api/seller/products` принимают `attributes` (ключ — код определения,
    `SELECT` — slug строкой, `MULTISELECT` — массив, `NUMBER`/`DIMENSIONS` — числа, `TEXT` —
    строка, `BOOL` — флаг; `null`/`[]` очищают), ответы отдают `attributes` в том же формате;
  - публикация (`publish`, `bulk publish`, `publishScheduled`) требует обязательных
    характеристик: `422 ATTRIBUTE_REQUIRED` с `details.missing`; отложенная публикация сохраняет
    дату и повторяет попытку; `duplicate` копирует значения; смена категории без `attributes`
    допустима только при совместимых значениях (`422 ATTRIBUTE_VALUE_INVALID`,
    `reason: CATEGORY_CHANGED`);
  - админ-категории получили `isActive`, `seoTitle`, `seoDescription`, `heroText`; публичные
    `GET /api/categories` и `GET /api/taxonomy` скрывают неактивные ветки.
- **Тесты**: unit — VO (20), `AdminTaxonomyService` (17), `SellerCatalogService` (+8),
  `visibleCategories` (+3); e2e — `taxonomy.e2e-spec.ts` (9), `product-attributes.e2e-spec.ts` (6),
  кейс витринных полей в `admin-categories.e2e-spec.ts`.

## 2. Файлы

Созданы:

- `apps/api/src/modules/catalog/domain/product-attributes.ts` (+ spec),
  `taxonomy.repository.ts`;
- `apps/api/src/modules/catalog/infrastructure/prisma-taxonomy.repository.ts`;
- `apps/api/src/modules/catalog/application/taxonomy.service.ts`,
  `admin-taxonomy.service.ts` (+ spec), `dto/admin-attribute.dto.ts`;
- `apps/api/src/modules/catalog/presentation/taxonomy.controller.ts`,
  `admin-attributes.controller.ts`;
- `apps/api/test/e2e/taxonomy.e2e-spec.ts`, `product-attributes.e2e-spec.ts`.

Изменены: `catalog.prisma` не менялась; `category.entity.ts` (+ spec), `category.repository.ts`,
`product.repository.ts`, `taxonomy`/`category`/`product` Prisma-репозитории,
`catalog.service.ts` (`visibleCategories`), `admin-category.service.ts` (+ spec),
`seller-catalog.service.ts` (+ spec), `dto/create-product.dto.ts`, `dto/admin-category.dto.ts`,
`catalog.module.ts`, `catalog/index.ts`, `admin-categories.e2e-spec.ts`; документация —
`docs/API.md`, `docs/DATA-MODEL.md`, `docs/ARCHITECTURE.md`, `docs/TESTING.md`, `docs/ROADMAP.md`,
`docs/decisions/0006-taxonomy-and-attributes.md`, `docs/product/product-map-plan-v1.md`,
`docs/product/catalog-taxonomy.md`.

## 3. Решения

- **Значения в API — по slug опций, в БД — `optionId`.** Slug стабилен и читаем в URL/фильтрах
  `attr[<код>]` (этап 1.3); `null`/`[]` очищают значение, форма определяется типом определения.
- **Обязательность — на публикации, не на сохранении.** Черновик можно вести неполным (кабинет
  бренда показывает, чего не хватает, этап 1.4); `publish`, `bulk publish` и `publishScheduled`
  отвечают `422 ATTRIBUTE_REQUIRED` с `details.missing`. Отложенная публикация дату не сбрасывает
  и повторит попытку — как у неактивного бренда и отсутствия активных вариантов.
- **`code`, `type`, `categoryId` и slug опции неизменяемы.** Это ключи значений, фильтров и URL;
  остальные поля (`name`, `help`, `unit`, `isRequired`, `isFilterable`, `includeDescendants`,
  `position`, `isActive`, синонимы) меняются без деплоя.
- **Значения пишутся вложенной записью вместе с товаром.** Отдельного «сохранения атрибутов» нет:
  `ProductRepository.create/update` получает готовые строки и пишет их в одной транзакции с
  полями/вариантами; сбой валидации не оставляет полутовар.
- **Смена категории проверяется по словарю.** Без `attributes` перенос разрешён, только если все
  текущие значения применимы к новой категории; иначе `422 ATTRIBUTE_VALUE_INVALID` с
  `reason: CATEGORY_CHANGED` — продавец присылает новый набор.
- **Публичный счётчик опций — без `shops`.** Модуль `catalog` не читает чужую схему (MVP §4):
  `productCount` считает опубликованные, не скрытые и не снятые модератором товары; активность
  бренда учитывается отдельно при фильтрации (1.3).
- **Разделение Zod и домена.** Zod проверяет JSON-форму (`attributes` — объект с ключами-кодами);
  смысл (тип, справочник, обязательность, единица измерения) — домен `ProductAttributes`, ошибки
  с `code`/`reason` в `details`.

## 4. Открытые вопросы и ограничения

- `D-06` — дерево из шести корней в данных, решение владельца не принято; механизм от выбора
  не зависит.
- `D-04` — ограничения категорий (пустой словарь, флаг `CATEGORY_RESTRICTIONS_ENABLED`) не
  реализованы, этап 10.1.
- Товары в скрытой категории (`isActive = false`) пока остаются в листинге, поиске и корзине:
  скрывается только ветка в `GET /api/categories` и `GET /api/taxonomy`. Поведение листинга и
  `SearchCategory` для скрытых разделов — решение этапа 1.3.
- Публичная карточка товара значения характеристик пока не отдаёт (проекция и фильтры — 1.3,
  блок `PDP-09` — 1.4).
- Слияние значений словаря («слить значения» из `ADM-29`) не реализовано.
- `isRequired` можно включить и после публикации: уже опубликованные товары остаются на витрине,
  повторная публикация потребует заполнить значение (осознанно: словарь меняется без деплоя).
- `attributeFacets`/`SearchProjection` значения не получают — это этап 1.3.

## 5. Проверки

- Миграций нет: `prisma validate` и `migrate deploy` — без изменений (33 миграции).
- `npm run seed:taxonomy` дважды — счётчики 24/89 стабильны, бэкфилл идемпотентен.
- API unit: 554 теста (было 506) — VO (20), `AdminTaxonomyService` (17), `SellerCatalogService`
  (+8), `visibleCategories` (+3); e2e: 268 сценариев (было 252) — `taxonomy.e2e-spec.ts` (9),
  `product-attributes.e2e-spec.ts` (6), витринные поля категорий (+1).
- `npm run check -w art-shop-backend` — зелёный (eslint, depcruise, tsc, unit, e2e);
  `npm run web:check` — 217 тестов зелёные (web не менялся).

## 6. Следующий шаг

Этап 1.3 — проекция поиска и фильтры из атрибутов: `ProductSearchDoc.attributes Json` и
`attributeFacets`, `SearchProjection.apply` пишет значения, `search:rebuild`, `GET /api/products?
attr[<код>]=…` (мультизначения через запятую, неизвестный код — `422`), счётчики фасетов и
решение по скрытым категориям в листинге.


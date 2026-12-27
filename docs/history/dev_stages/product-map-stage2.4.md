# Программа продуктовой карты · цикл 2 · этап 2.4: варианты до трёх осей и фото по варианту

**Дата:** 2026-12-28.
**План:** [`docs/product/product-map-plan-v1.md`](../../product/product-map-plan-v1.md), §4.4.4.
**Статус:** закрыт — варианты получили оси (до трёх), SKU в бренде и фото; кабинет собирает
комбинации матрицей, витрина выбирает значения осей и переключает галерею/цену/срок.

## 1. Что сделано

### 1.1 Схема и миграция (`variant_axes`)

- `ProductVariant`: `shopId` (копия `Product.shopId`, бэкфилл миграции), `axisValues Json @default("{}")`,
  `sku String?`, `imageMediaId String?`; `@@unique([shopId, sku])`.
- CHECK `ProductVariant_axis_values_chk` (`jsonb_typeof(axisValues) = 'object'`); частичный
  уникальный индекс `ProductVariant_axes_active_uq` по `(productId, (axisValues::text)) WHERE isActive AND axisValues <> '{}'`.
- `ProductImage.variantId` не добавлялся (см. решения).

### 1.2 Домен

- `catalog/domain/variant-axes.ts`: `normalizeVariantAxes` (≤ 3 осей, имя 1–40, значение 1–60),
  `normalizeVariantSku`, `axisSignature`, `assertVariantAxes` (один набор осей, уникальные
  комбинации → `422 VARIANT_CONFLICT`), `assertUniqueVariantSkus` (`409 VARIANT_SKU_TAKEN`),
  `assertVariantImages` (`422 VARIANT_IMAGE_INVALID` / `422 VARIANT_CONFLICT`), `variantImageUrl`.
- Unit `variant-axes.spec.ts` (20 тестов).

### 1.3 API и сервисы

- DTO `create-product.dto.ts`: `axisValues`, `sku`, `imageMediaId` в схемах создания и правки варианта.
- `SellerCatalogService`: проверки осей/SKU/фото до транзакции; `SellerVariantView.imageUrl`;
  `duplicate` копирует оси и фото, но не SKU; `isDocumentChanged` учитывает оси.
- `PrismaProductRepository`: `shopId`/`axisValues`/`sku`/`imageMediaId` в create/syncVariants;
  маппинг уникальных индексов (`VARIANT_SKU_TAKEN`, `VARIANT_CONFLICT` 422); очистка `imageMediaId`
  при замене галереи; `PrismaStockRepository.toVariant` — новые поля.
- Публичная карточка: `variants[]` отдаёт `axisValues`, `sku`, `imageUrl`.
- e2e `product-variants.e2e-spec.ts` (7 тестов).

### 1.4 Web

- `api/types.ts`: новые поля `ProductCardVariant`, `SellerVariant`, `CreateProductInput`, `UpdateProductVariantInput`.
- `features/product/variantSelection.ts`: `variantAxes`, `optionState`, `chooseAxisValue`, `findVariant`, `isPurchasable`.
- `ProductPage`: выбор значений осей (кнопки с `aria-pressed`, недоступное значение — «значение — нет в наличии»),
  галерея с фото варианта первым, сброс активного фото при смене варианта.
- `features/seller/variantAxes.ts`: `parseAxisValues`, `toAxisDrafts`, `buildVariantCombos` (≤ 20),
  `mergeVariantRows`, `validateVariantDrafts`, `toAxisDraftInputs`.
- `VariantAxesEditor` + матрица комбинаций в `ProductForm` и `ProductEditForm`; SKU и фото варианта
  в строке варианта; `ProductEditForm` умеет добавлять варианты через матрицу.
- Тесты: `variantSelection.test.ts` (8), `variantAxes.test.ts` (13), PDP (+2), `ProductForm` (+1), `ProductEditForm` (+1).

## 2. Файлы

Созданы:

- `apps/api/prisma/migrations/20261228013312_variant_axes/migration.sql`;
- `apps/api/src/modules/catalog/domain/variant-axes.ts` (+ `variant-axes.spec.ts`);
- `apps/api/test/e2e/product-variants.e2e-spec.ts`;
- `apps/web/src/features/product/variantSelection.ts` (+ test);
- `apps/web/src/features/seller/variantAxes.ts` (+ test), `VariantAxesEditor.tsx`;
- `docs/history/dev_stages/product-map-stage2.4.md` (этот отчёт).

Изменены: `catalog.prisma`, `product.entity.ts`, `product.repository.ts`, `prisma-product.repository.ts`,
`prisma-stock.repository.ts`, `create-product.dto.ts`, `seller-catalog.service.ts` (+ spec),
`catalog.controller.ts`, `catalog/index.ts`, e2e `admin-categories`/`recommendations`, integration
`catalog-stock`; web — `api/types.ts`, `ProductPage.tsx` (+ test), `ProductForm.tsx` (+ test),
`ProductEditForm.tsx` (+ test), `QuickAddButton.test.tsx`, `SellerProducts.test.tsx`;
документация — `docs/API.md`, `docs/DATA-MODEL.md`, `docs/ROADMAP.md`, `docs/STATUS.md`,
`docs/product/product-map-plan-v1.md`, `docs/history/dev_stages/README.md`.

## 3. Решения

- `409 VARIANT_CONFLICT` (fallback БД при дубле названия) сохранён; дубль комбинации осей и разный
  набор осей — `422 VARIANT_CONFLICT` (как требует план). Новые коды: `409 VARIANT_SKU_TAKEN`,
  `422 VARIANT_IMAGE_INVALID`.
- Фото варианта хранится в `ProductVariant.imageMediaId`; `ProductImage.variantId` не добавлялся:
  галерея заменяется целиком (`deleteMany` + `createMany`), привязка на строках галереи терялась бы
  при каждом сохранении. Одно фото на вариант (UI и API).
- Уникальность SKU в бренде обеспечивает БД: денормализованный `ProductVariant.shopId` + `@@unique([shopId, sku])`.
- На PDP «недоступная комбинация» выражается значением оси: значение неактивно с причиной «нет в наличии»,
  если все варианты с ним недоступны; несуществующая комбинация перенастраивает другую ось на ближайший
  покупаемый вариант (`chooseAxisValue`).
- `axisValues` — `Record<string, string>` (ключ — название оси), порядок ключей не важен (сравнение по
  отсортированным ключам, jsonb порядок не гарантирует).

## 4. Заглушки

Новых заглушек нет.

## 5. Проверки

- `npm run prisma:validate` — зелёный; миграция `variant_axes` применена к dev- и test-базе.
- `npm run typecheck` (apps/api) — зелёный (оба tsconfig).
- `npx vitest run src/modules/catalog` — 21 файл / 266 тестов зелёные.
- `npx vitest run --config vitest.e2e.config.ts test/e2e/product-variants.e2e-spec.ts` — 7 тестов зелёные.
- `npx eslint` (catalog + затронутые тесты) и `npm run depcruise` — зелёные.
- `npm run check` (apps/web): eslint, tsc, vitest — 64 файла / 301 тест зелёные.

## 6. Ограничения и риски

- Фото варианта в e2e не проверяется через реальный upload `media` (нужен полный цикл загрузки);
  маппинг URL закрыт unit'ом `variantImageUrl` и web-тестом PDP.
- UI привязывает одно фото на вариант; несколько фото на вариант — отдельная задача.
- Внешние ссылки (`imageUrls`) к варианту привязать нельзя — только файлы `media`.
- Порядок осей после перезагрузки формы — по порядку ключей JSON (jsonb сортирует ключи).

## 7. Следующий шаг

Этап 2.5 плана — архив, удаление, страница «Продано»: запрет удаления товара с заказами
(`409 PRODUCT_HAS_ORDERS`), состояние `SYS-02` (410) и `/archive/{slug}-{id}`.


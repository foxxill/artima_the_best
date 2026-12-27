# «Кабинеты v1» — этап 6: массовые операции и копирование товара

**Дата:** 2026-12-27.
**План:** [`docs/product/cabinets-v1-plan.md`](../../product/cabinets-v1-plan.md), этап 6.
**Статус:** закрыт полностью — api/web-проверки зелёные, e2e отдельного файла проходит.

## 1. Что сделано

- DTO массовых операций `bulk-products.dto.ts`: `productIds` 1–50, ровно одно из `patch`
  (`isHidden?`, `leadTimeDays?` 0–60/`null`, `categoryId?`) или `action`
  (`publish|unpublish|archive`), пустой `patch` — `422`;
- `SellerCatalogService.bulkUpdate`: одна проверка категории до цикла
  (`422 CATEGORY_NOT_FOUND`), дубли id схлопываются, по товару вызывается существующий метод
  (`setProductVisibility`/`updateProduct`/`publishProduct`/`unpublishProduct`/`archiveProduct`);
  доменная ошибка по товару попадает в `failed`, неожиданные ошибки пробрасываются;
- `SellerCatalogService.duplicateProduct`: копия черновиком с суффиксом « (копия)» (обрезка до
  160), новый `slug` через `createWithSlug` (ретрай на `PRODUCT_SLUG_TAKEN`), та же категория,
  описание, материалы, теги, срок, варианты (с `isActive`) и галерея в исходном порядке;
  остаток: безлимит → безлимит, конечный → `0`; после commit — `media.syncProductMedia`
  (ошибка только логом) и `applySearch`;
- `ProductRepository.findImages` — источники галереи из `catalog.ProductImage`
  (`mediaId`/`externalUrl`/порядок/обложка/alt). Причина: `ProductWithVariants.imageMediaIds`
  не сохраняет порядок mixed-галереи (файлы + внешние ссылки), поэтому копирование не может
  восстанавливать позиции по нему;
- `CreateVariantData.isActive` (по умолчанию `true`) — копия сохраняет активность вариантов;
- API: `POST /api/seller/products/bulk` (`200`, `HttpCode(200)` вместо дефолтного `201`) и
  `POST /api/seller/products/:id/duplicate` (`201`);
- web: `api/seller.ts` (`bulkUpdateProducts`, `duplicateProduct`), типы `BulkProductPatch`/
  `BulkProductsInput`/`BulkProductResult`, хуки `useBulkUpdateProducts`/`useDuplicateProduct`;
  `SellerProducts` — чекбоксы, панель `BulkPanel` (публикация, снятие, скрытие/показ, архив,
  срок изготовления, категория), тост по итогу, список отказов с кодами, кнопка «Копировать»;
  `SellerOrdersPage` показывает срок изготовления позиции заказа.

## 2. Файлы

Созданы:

- `apps/api/src/modules/catalog/application/dto/bulk-products.dto.ts` (+ `.spec.ts`);
- `apps/api/test/e2e/seller-products-bulk.e2e-spec.ts`.

Изменены:

- `apps/api/src/modules/catalog/domain/product.repository.ts` (`findImages`, `isActive`),
  `infrastructure/prisma-product.repository.ts` (реализация `findImages`, `isActive` в create),
  `application/seller-catalog.service.ts` (+ spec), `presentation/seller-catalog.controller.ts`,
  `index.ts`;
- `apps/web/src/api/types.ts`, `apps/web/src/api/seller.ts`,
  `apps/web/src/features/seller/queries.ts`,
  `apps/web/src/features/seller/SellerProducts.tsx` (+ test),
  `apps/web/src/features/orders/SellerOrdersPage.tsx`;
- `docs/API.md`, `apps/web/README.md`.

## 3. Решения

- **Галерея копируется по источникам, а не по `imageMediaIds`.** Порядок mixed-галереи в
  `ProductWithVariants` теряется (в `imageMediaIds` только файлы, без позиций внешних ссылок),
  поэтому добавлен маленький read `findImages` в собственную схему `catalog`; URL файлов
  приходят через публичный `MediaService.getPublicUrls`.
- **Файлы `media` переиспользуются.** `assertAttachable` проверяет только владельца и статус
  `READY`, `MediaUsage` уникален по `[mediaId, ownerType, ownerId]` → копия получает свои
  usage-строки без дублирования физических файлов.
- **Конечный остаток копии — 0, безлимит — безлимит.** Иначе один и тот же физический товар
  учитывался бы дважды.
- **`isActive` вариантов сохраняется** (добавлено необязательное поле в `CreateVariantData`);
  иначе архивные/неактивные варианты в копии стали бы активными и подняли `priceFromMinor`.
- **`bulk` отвечает `200`, а не `201`:** это команда над существующей коллекцией, статус
  зафиксирован в `docs/API.md` и e2e.
- **Частичные ошибки видны в UI списком кодов**; отказавшие товары остаются выбранными для
  повторной попытки.

## 4. Проверки

Выполнено (зелёное):

- API unit: `seller-catalog.service.spec.ts` +7 сценариев (пачка с частичными ошибками,
  `SHOP_NOT_ACTIVE`, категория до цикла, копия с конечным и безлимитным остатком, чужой товар,
  `NO_ACTIVE_VARIANTS`, `MEDIA_NOT_READY`), `bulk-products.dto.spec.ts` — 5 сценариев валидации;
- API e2e `seller-products-bulk.e2e-spec.ts` — 8 сценариев: роли (401/403), массовое скрытие и
  срок, публикация/архив, `failed` для чужих и несуществующих, валидация (`422`), копия
  опубликованного товара, копия безлимита, `404` при копировании чужого;
- `tsc --noEmit` и `tsc -p tsconfig.test.json` — 0 ошибок;
- web: `SellerProducts.test.tsx` +3 сценария (панель и `bulkUpdateProducts`, частичные ошибки,
  «Копировать»); `tsc --noEmit` — 0 ошибок.

## 5. Ограничения

- Массовая операция — это N последовательных транзакций и N обновлений проекции поиска
  (≤50); специального батч-эндпоинта нет осознанно.
- Копия не переносит персонализацию и отложенную публикацию (последней пока нет — этап 7).
- `alt`-тексты копируются как есть; AI-генерация alt — вне цикла.
- Копирование доступно и для архивных товаров: копия становится черновиком.

## 6. Следующий шаг

Этап 7 — планирование публикаций: `Product.scheduledPublishAt` + индекс, маршруты
`schedule`/`cancel`, воркер `ProductPublishWorker` с флагом `PRODUCT_PUBLISH_WORKER_ENABLED`,
поле «Опубликовать в» и бейдж «Запланирован».

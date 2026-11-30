# Этап 11 — границы модулей, жизненный цикл товара и медиа

**Статус:** закрыт · **Дата:** 30.11.2026 · **Основа:** `ARCHITECTURE-MVP.md`,
`docs/ROADMAP.md`, требование «модуль = будущий микросервис»

## Цель

Сделать новые функции без новых кросс-схемных чтений: `media` владеет использованием
файлов, `catalog` — жизненным циклом товара, `search`/`orders`/`media` — своими
maintenance-воркерами. Полный отказ `search` от cross-module SQL вынесен в 11A.

## Что сделано

### 1. `MediaUsage`: `media` владеет привязкой файлов

- Миграция `20261130034247_media_usage_and_image_derivatives`:
  - `media.MediaUsage` (`mediaId`, `ownerUserId`, `ownerType`, `ownerId`);
  - backfill из `catalog.ProductImage` — одноразовая миграция, runtime-код чужие схемы не читает.
- `MediaService.syncProductMedia(ownerUserId, productId, mediaIds)`:
  - проверяет владение/`READY`;
  - синхронизирует использования в транзакции только внутри `media`.
- `catalog` вызывает `syncProductMedia` после создания/правки галереи. При создании id
  товара генерируется заранее, при ошибке создания usage снимается компенсацией.
- `DELETE /api/media/:id` → `204`; привязанный файл → `409 MEDIA_IN_USE`.
- `MediaCleanupWorker`: `PENDING/FAILED` старше TTL, `READY` без usage старше TTL.
  Воркер читает только `media.*` и не запускается без S3.

### 2. Жизненный цикл товара

- `POST /api/seller/products/:id/unpublish` — `PUBLISHED → DRAFT`;
- `POST /api/seller/products/:id/archive` — `DRAFT/PUBLISHED → ARCHIVED`;
- `POST /api/seller/products/:id/restore` — `ARCHIVED → DRAFT`;
- `PATCH /api/seller/products/:id/visibility` — `{ isHidden }`;
- `publish` из `ARCHIVED` → `412 INVALID_STATUS_TRANSITION`, сначала `restore`;
- смена статуса/видимости обновляет `search.ProductSearchDoc` через публичный
  `SearchProjection.refresh`; задача эмбеддинга не создаётся.

### 3. `card`/`thumb` в витрине

- `catalog.Product`: `imageCardUrls`, `imageThumbUrls`; backfill копирует `imageUrls`.
- `MediaService.getPublicUrls` возвращает `{ full, card, thumb }`.
- Листинг и поиск отдают `imageUrls` = `card`, `imageThumbUrls` = `thumb`;
  карточка товара по-прежнему отдаёт `imageUrls` = `full`.

### 4. Maintenance-воркеры по модулям

- `SearchMaintenanceWorker`: TTL `UserInteraction`, старые `DONE/FAILED` `EmbeddingJob`;
- `OrderMaintenanceWorker`: `Checkout` без заказов старше TTL;
- `MediaCleanupWorker`: см. выше.
- Никакого общего воркера над чужими схемами.

## Переменные окружения

```dotenv
MEDIA_CLEANUP_WORKER_ENABLED=true
MEDIA_CLEANUP_INTERVAL_MINUTES=60
MEDIA_PENDING_RETENTION_MINUTES=60
MEDIA_READY_ORPHAN_RETENTION_HOURS=168
SEARCH_MAINTENANCE_WORKER_ENABLED=true
ORDER_MAINTENANCE_WORKER_ENABLED=true
MAINTENANCE_INTERVAL_MINUTES=60
USER_INTERACTION_RETENTION_DAYS=180
EMBEDDING_JOB_RETENTION_DAYS=30
CHECKOUT_RETENTION_DAYS=30
```

В тестах все воркеры выключены.

## Проверки

- `npm run typecheck -w art-shop-backend` — зелёный;
- `npm run lint -w art-shop-backend` — зелёный;
- `npm run depcruise -w art-shop-backend` — 256 модулей, нарушений нет;
- `npm run test:unit -w art-shop-backend` — 37 файлов, 204 теста;
- `npm run test:e2e -w art-shop-backend` — 12 файлов, 95 тестов;
- миграция применена, `prisma generate` выполнен.

## Отклонения и задел

- **11A не входит в этот этап.** `search` всё ещё JOIN'ит `catalog` и читает `cart`/`orders`
  в рекомендациях. Это существующий долг, помеченный `// MVP: cross-module read`.
- **Backfill `card`/`thumb`** для старых товаров копирует `full`; после пересохранения
  галереи URL становятся производными.
- **Web-UI** кнопок архива/скрытия не делался: API готов, витрина использует `card`/`thumb`
  из листинга автоматически.
- **Checkout** с заказами не удаляется: `Order.checkoutId` — `Restrict`, история заказов
  сохраняется.
- **Сбой синхронизации `MediaUsage`** после успешной правки товара логируется, но не
  чинится автоматически: reconciliation-воркер — задел на следующий этап.
